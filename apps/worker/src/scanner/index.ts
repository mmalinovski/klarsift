import crypto from "node:crypto";
import {
  evaluateSymbolReachability,
  type PackageFinding,
  type ReachabilityTier,
  type SbomComponentSummary,
  type ScanPayload,
  type ScanReport,
  type VexJustification,
} from "@klarsift/shared";
import { safeShallowClone } from "./clone.js";
import { generateBsiSbom } from "./sbom.js";
import { analyzeTypeScriptReachability, fullComponentName, inspectCraHygiene } from "./reachability.js";
import { queryOsvAndKev } from "./osv-kev.js";
import { buildOpenVexDocument } from "./openvex.js";

export async function runFullRepoScan(owner: string, repo: string): Promise<ScanPayload> {
  const tTotal0 = performance.now();
  const clone = await safeShallowClone(owner, repo);

  try {
    const hygiene = inspectCraHygiene(clone.repoDir);
    const sbomRes = await generateBsiSbom(clone.repoDir, clone.workDir);
    const reach = analyzeTypeScriptReachability(clone.repoDir, sbomRes.bom);
    const components = sbomRes.bom.components || [];

    // Compute reachable PURLs first so OSV.dev detail resolution prioritizes all reachable alerts (never miss a 24h ENISA KEV)
    const reachablePurls = new Set<string>();
    for (const comp of components) {
      if (!comp.purl) continue;
      const ref = comp["bom-ref"] || comp.purl;
      const name = fullComponentName(comp);
      const props = comp.properties || [];
      const isDev =
        props.some((p) => p.name === "cdx:npm:package:development" && p.value === "true") ||
        (reach.devDeps.has(name) && !reach.prodDeps.has(name));
      const isTypeOnly =
        props.some((p) => p.name === "cdx:npm:package:type-only" && p.value === "true") ||
        (reach.typeOnlyImports.has(name) && !reach.runtimeImports.has(name));
      if (reach.reachableRefs.has(ref) && !isDev && !isTypeOnly) {
        reachablePurls.add(comp.purl);
      }
    }

    const osvRes = await queryOsvAndKev(components, reachablePurls);
    const findings: PackageFinding[] = [];
    const componentSummaries: SbomComponentSummary[] = [];

    let rawVulnCount = 0;
    let reachableVulnCount = 0;
    let prunedVulnCount = 0;
    let kevCount = 0;
    let reachableKevCount = 0;
    let reachableComponentCount = 0;

    for (const comp of components) {
      const ref = comp["bom-ref"] || comp.purl || `${comp.name}@${comp.version || "0.0.0"}`;
      const name = fullComponentName(comp);
      const version = comp.version || "unknown";
      const purl = comp.purl || `pkg:npm/${name}@${version}`;
      const props = comp.properties || [];

      const isDevFlag =
        props.some((p) => p.name === "cdx:npm:package:development" && p.value === "true") ||
        (reach.devDeps.has(name) && !reach.prodDeps.has(name));
      const isTypeOnlyFlag =
        props.some((p) => p.name === "cdx:npm:package:type-only" && p.value === "true") ||
        (reach.typeOnlyImports.has(name) && !reach.runtimeImports.has(name));

      const isGraphReachable = reach.reachableRefs.has(ref) && !isDevFlag && !isTypeOnlyFlag;
      if (isGraphReachable) reachableComponentCount++;

      const compScope: SbomComponentSummary["scope"] = isGraphReachable
        ? "reachable"
        : isDevFlag
          ? "dev_only"
          : isTypeOnlyFlag
            ? "type_only"
            : "unreachable";

      const vulns = osvRes.vulnsByPurl.get(purl) || [];
      const primaryLicense =
        comp.licenses?.[0]?.license?.id ||
        comp.licenses?.[0]?.license?.name ||
        comp.licenses?.[0]?.expression ||
        null;
      const hasSha512 = Boolean(comp.hashes?.some((h) => h.alg === "SHA-512" || h.alg === "SHA-256"));

      componentSummaries.push({
        name,
        version,
        purl,
        license: primaryLicense,
        hasSha512,
        scope: compScope,
        vulnCount: vulns.length,
      });

      if (vulns.length === 0) continue;

      rawVulnCount += vulns.length;
      const pkgKevs = vulns.filter((v) => v.isKev).length;
      kevCount += pkgKevs;

      let tier: ReachabilityTier;
      let vexStatus: "affected" | "not_affected";
      let vexJustification: VexJustification | null;
      let reason: string;

      if (isGraphReachable) {
        tier = "reachable";
        vexStatus = "affected";
        vexJustification = null;
        reason = reach.reachableReason.get(ref) || "Imported in runtime code path";
        reachableVulnCount += vulns.length;
        reachableKevCount += pkgKevs;
      } else if (isDevFlag) {
        tier = "proven_absent_dev";
        vexStatus = "not_affected";
        vexJustification = "component_not_present";
        reason = "devDependency / build-only tool (excluded from production runtime)";
        prunedVulnCount += vulns.length;
      } else if (isTypeOnlyFlag) {
        tier = "proven_absent_type_only";
        vexStatus = "not_affected";
        vexJustification = "vulnerable_code_not_present";
        reason = `TypeScript type-only import (${(reach.typeOnlyImports.get(name) || []).join(", ")}) — erased at compile time`;
        prunedVulnCount += vulns.length;
      } else {
        tier = "statically_unreachable";
        vexStatus = "not_affected";
        vexJustification = "vulnerable_code_not_in_execute_path";
        reason = "Unreachable from any runtime entrypoint in the TypeScript/JavaScript dependency graph";
        prunedVulnCount += vulns.length;
      }

      const evidenceLocations =
        reach.runtimeImports.get(name) || reach.typeOnlyImports.get(name) || [];
      const sampleCalls = reach.symbolCalls.get(name) || [];
      const isDirectImport = (reach.runtimeImports.get(name)?.length || 0) > 0;

      const enrichedVulns =
        tier === "reachable"
          ? vulns.map((v) => {
              if (!v.vulnerableSymbols || v.vulnerableSymbols.length === 0) return v;
              const sym = evaluateSymbolReachability({
                vulnerableSymbols: v.vulnerableSymbols,
                isDirectImport,
                sampleCalls,
                hasDynamicImports: reach.dynamicImportExpressions > 0,
              });
              return {
                ...v,
                symbolMatchStatus: sym.symbolMatchStatus,
                ...(sym.matchedSymbols.length > 0 ? { matchedSymbols: sym.matchedSymbols } : {}),
              };
            })
          : vulns;

      findings.push({
        packageName: name,
        version,
        purl,
        tier,
        vexStatus,
        vexJustification,
        reason,
        evidenceLocations,
        sampleCalls,
        vulnerabilities: enrichedVulns,
      });
    }

    // Sort: reachable + KEV first, then highest vuln count
    findings.sort((a, b) => {
      const aReach = a.tier === "reachable" ? 0 : 1;
      const bReach = b.tier === "reachable" ? 0 : 1;
      if (aReach !== bReach) return aReach - bReach;
      const aKev = a.vulnerabilities.some((v) => v.isKev) ? 0 : 1;
      const bKev = b.vulnerabilities.some((v) => v.isKev) ? 0 : 1;
      if (aKev !== bKev) return aKev - bKev;
      return b.vulnerabilities.length - a.vulnerabilities.length;
    });

    const noiseReductionPct =
      rawVulnCount > 0 ? Math.round((prunedVulnCount / rawVulnCount) * 100) : 0;

    const report: ScanReport = {
      id: crypto.randomUUID(),
      owner,
      repo,
      repoUrl: `https://github.com/${owner}/${repo}`,
      commitSha: clone.commitSha,
      scannedAt: new Date().toISOString(),
      durationMs: {
        clone: clone.durationMs,
        sbom: sbomRes.durationMs,
        ast: reach.durationMs,
        osv: osvRes.durationMs,
        total: Math.round(performance.now() - tTotal0),
      },
      metrics: {
        sourceFilesParsed: reach.sourceFilesParsed,
        totalComponents: components.length,
        reachableComponents: reachableComponentCount,
        prunedComponents: Math.max(0, components.length - reachableComponentCount),
        rawVulnCount,
        reachableVulnCount,
        prunedVulnCount,
        noiseReductionPct,
        kevCount,
        reachableKevCount,
        dynamicImportExpressions: reach.dynamicImportExpressions,
      },
      bsiCheck: sbomRes.bsiCheck,
      hygiene,
      findings,
      components: componentSummaries,
    };

    const vex = buildOpenVexDocument(owner, repo, clone.commitSha, findings);

    return {
      report,
      sbom: sbomRes.bom,
      vex,
    };
  } finally {
    clone.cleanup();
  }
}

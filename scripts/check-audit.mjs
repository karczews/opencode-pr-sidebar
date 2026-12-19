import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";

// Gates `npm audit` on moderate+ findings except those listed in
// audit-exceptions.json with a justification. An allowlisted advisory can
// never mask a new one: every finding is evaluated individually.
//
// The default mode audits production dependencies only (the PR gate). Pass
// --include-dev to audit build/test tooling too: advisories are published
// against already-installed versions, so the full tree drifts without any
// repo change. The scheduled audit workflow runs that mode.
const INCLUDE_DEV = process.argv.includes("--include-dev");
const THRESHOLD = new Set(["moderate", "high", "critical"]);

export function advisoryIds(vulnerability) {
	const ids = new Set();
	for (const via of vulnerability.via ?? []) {
		if (via !== null && typeof via === "object" && typeof via.url === "string") {
			const match = /\/advisories\/(GHSA-[a-z0-9-]+)/i.exec(via.url);
			if (match) {
				ids.add(match[1].toUpperCase());
			}
		}
	}
	return ids;
}

export function evaluate(report, exceptions) {
	const allowed = new Set(Object.keys(exceptions).map((id) => id.toUpperCase()));
	const failures = [];
	for (const [name, vulnerability] of Object.entries(report.vulnerabilities ?? {})) {
		if (!THRESHOLD.has(vulnerability.severity)) {
			continue;
		}
		const ids = advisoryIds(vulnerability);
		// Entries without advisory objects are transitive consequences of the
		// advisories carried by their root entries, which are evaluated on
		// their own rows. Allowlisting a root accepts its whole chain.
		if (ids.size === 0) {
			continue;
		}
		const unlisted = [...ids].filter((id) => !allowed.has(id));
		if (unlisted.length > 0) {
			failures.push({
				name,
				severity: vulnerability.severity,
				range: vulnerability.range,
				advisories: [...ids],
				fixAvailable: vulnerability.fixAvailable,
			});
		}
	}
	return failures;
}

function loadReport() {
	let report = null;
	const args = ["audit", "--json"];
	if (!INCLUDE_DEV) {
		args.push("--omit=dev");
	}
	try {
		report = JSON.parse(
			execFileSync("npm", args, {
				encoding: "utf8",
				stdio: ["ignore", "pipe", "pipe"],
			}),
		);
	} catch (error) {
		// npm audit exits nonzero when findings meet its threshold, but the
		// JSON report is still on stdout.
		const output = error.stdout?.toString() ?? "";
		try {
			report = JSON.parse(output);
		} catch {
			report = null;
		}
	}
	// A JSON error envelope (e.g. registry failures) has no `vulnerabilities`
	// map and must never count as a clean audit.
	if (!isUsableReport(report)) {
		console.error("check-audit: npm audit produced no usable report");
		process.exit(1);
	}
	return report;
}

export function isUsableReport(report) {
	return (
		report !== null && typeof report === "object" && typeof report.vulnerabilities === "object"
	);
}

function main() {
	const unknown = process.argv.slice(2).filter((arg) => arg !== "--include-dev");
	if (unknown.length > 0) {
		console.error(`check-audit: unknown argument(s): ${unknown.join(", ")}`);
		process.exit(2);
	}
	const exceptions = JSON.parse(readFileSync("audit-exceptions.json", "utf8"));
	const failures = evaluate(loadReport(), exceptions);
	if (failures.length > 0) {
		for (const failure of failures) {
			console.error(
				`${failure.severity} ${failure.name} ${failure.range ?? ""} advisories: ${failure.advisories.join(", ") || "unknown"} fixAvailable: ${JSON.stringify(failure.fixAvailable)}`,
			);
		}
		console.error(
			`check-audit failed (${INCLUDE_DEV ? "all dependencies" : "production dependencies"}): unlisted moderate+ advisories; add entries with justification to audit-exceptions.json only after review`,
		);
		process.exit(1);
	}
	console.log(
		`check-audit ok (${INCLUDE_DEV ? "all dependencies" : "production dependencies"}: no unlisted moderate+ advisories)`,
	);
}

function isEntryPoint() {
	try {
		return realpathSync(process.argv[1] ?? "") === fileURLToPath(import.meta.url);
	} catch {
		return false;
	}
}

if (isEntryPoint()) {
	main();
}

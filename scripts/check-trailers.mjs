#!/usr/bin/env node
// Rejects commit messages carrying AI attribution trailers (issue #51).
// Usage: check-trailers.mjs <commit-msg-file>   (git commit-msg hook)
//        check-trailers.mjs --range <base>..<head> (CI: every commit in a PR)
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const FORBIDDEN = /^\s*(co-authored-by|claude-session)\s*:/im;

/** @param {string} message @returns {string | null} offending line, if any */
export function findForbiddenTrailer(message) {
  const body = message
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .join("\n");
  const m = body.match(FORBIDDEN);
  return m ? m[0].trim() : null;
}

function main(argv) {
  if (argv[0] === "--range") {
    const out = execFileSync("git", ["log", "--format=%H%x00%B%x01", argv[1]], { encoding: "utf8" });
    let bad = 0;
    for (const entry of out.split("\x01")) {
      const [sha, msg] = entry.replace(/^\n/, "").split("\x00");
      if (!sha || msg === undefined) continue;
      const hit = findForbiddenTrailer(msg);
      if (hit) {
        bad++;
        console.error(`::error::Commit ${sha.slice(0, 7)} has forbidden trailer "${hit}"`);
      }
    }
    if (bad) process.exit(1);
    console.log("No forbidden trailers found.");
    return;
  }
  const hit = findForbiddenTrailer(readFileSync(argv[0], "utf8"));
  if (hit) {
    console.error(`Commit rejected: forbidden trailer "${hit}". Remove Co-Authored-By / Claude-Session lines.`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));

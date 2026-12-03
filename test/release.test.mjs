import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

test("release waits for CI on the exact commit and never runs local builds", () => {
  const root = mkdtempSync(join(tmpdir(), "hsulab-release-"));
  const bin = join(root, "bin");
  const log = join(root, "calls.log");
  const commit = "a".repeat(40);
  try {
    mkdirSync(bin);
    writeFileSync(
      join(root, "release.sh"),
      readFileSync(new URL("../release.sh", import.meta.url)),
    );
    for (const [name, script] of [
      [
        "git",
        `printf 'git %s\\n' "$*" >> "$RELEASE_LOG"
case "$1" in
  status) printf '%s' "$RELEASE_DIRTY" ;;
  remote) echo 'git@github.com:ncku-hsulab/hsulab-web.git' ;;
  rev-parse) [ "$2" != "--verify" ] || exit 1; echo "$RELEASE_COMMIT" ;;
esac`,
      ],
      [
        "gh",
        `printf 'gh %s\\n' "$*" >> "$RELEASE_LOG"
if [ "$1 $2" = "run list" ]; then
  [ "$RELEASE_API_FAIL" != "1" ] || exit 1
  # gh applies the --jq filter: only a CI run for the asked commit comes back.
  case " $* " in
    *" --commit $RELEASE_CI_COMMIT "*) [ -z "$RELEASE_CI_COMMIT" ] || printf '%s\\n' "$RELEASE_CI_RUN" ;;
  esac
fi`,
      ],
      ["mise", `echo 'mise invoked' >> "$RELEASE_LOG"; exit 99`],
    ])
      writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${script}\n`, { mode: 0o700 });
    const passed = "completed|success|https://github.test/run/1";
    for (const scenario of [
      // No run yet, another commit's run, GitHub unreachable, or still running: give up at the deadline.
      { ciCommit: "", run: passed, dirty: "", apiFail: "", dry: false, status: 1 },
      { ciCommit: "b".repeat(40), run: passed, dirty: "", apiFail: "", dry: false, status: 1 },
      { ciCommit: commit, run: passed, dirty: "", apiFail: "1", dry: false, status: 1 },
      {
        ciCommit: commit,
        run: "in_progress||https://github.test/run/1",
        dirty: "",
        apiFail: "",
        dry: false,
        status: 1,
      },
      {
        ciCommit: commit,
        run: "completed|failure|https://github.test/run/1",
        dirty: "",
        apiFail: "",
        dry: false,
        status: 1,
      },
      { ciCommit: commit, run: passed, dirty: " M file", apiFail: "", dry: false, status: 1 },
      { ciCommit: commit, run: passed, dirty: "", apiFail: "", dry: true, status: 0 },
      { ciCommit: commit, run: passed, dirty: "", apiFail: "", dry: false, status: 0 },
    ]) {
      writeFileSync(log, "");
      const result = spawnSync(
        "bash",
        [join(root, "release.sh"), "v9.8.7", ...(scenario.dry ? ["--dry-run"] : [])],
        {
          encoding: "utf8",
          timeout: 5000,
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            RELEASE_LOG: log,
            RELEASE_COMMIT: commit,
            RELEASE_CI_COMMIT: scenario.ciCommit,
            RELEASE_CI_RUN: scenario.run,
            // Waiting is the script's loop; here every lookup is the last one.
            RELEASE_CI_TIMEOUT: "0",
            RELEASE_CI_INTERVAL: "0",
            RELEASE_DIRTY: scenario.dirty,
            RELEASE_API_FAIL: scenario.apiFail,
          },
        },
      );
      assert.equal(result.status, scenario.status, result.stderr);
      const calls = readFileSync(log, "utf8");
      assert.doesNotMatch(calls, /mise invoked|bun|npm/);
      if (scenario.status || scenario.dry) {
        assert.doesNotMatch(calls, /git tag |git push |gh release create/);
      } else {
        assert.ok(calls.includes(`git tag -a v9.8.7 ${commit} -m Release v9.8.7`));
        assert.ok(calls.includes("git push origin refs/tags/v9.8.7"));
        assert.ok(calls.includes("gh release create v9.8.7"));
      }
      if (!scenario.dirty) {
        for (const filter of [
          "--repo ncku-hsulab/hsulab-web",
          `--commit ${commit}`,
          "--json headSha,workflowName",
          `.headSha == "${commit}"`,
          '.workflowName == "CI"',
        ])
          assert.ok(calls.includes(filter), `Missing CI filter: ${filter}`);
        // GitHub's branch filter hides runs that exist for the commit.
        assert.doesNotMatch(calls, /--branch/);
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

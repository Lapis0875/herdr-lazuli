import { test } from "node:test";
import assert from "node:assert/strict";
import {
  UNAME, SH_MAC, SH_LINUX, LOAD, FULL, HEARTBEAT_MS, STALE_MS, osOf, scriptFor, parse, level, fresh, same,
} from "../mods/lazuli/core/machine-stats.js";

const FIGURES = ["cpu", "gpu", "ram", "disk", "temp", "watts"];

test("constants", () => {
  assert.equal(UNAME, "uname -s");
  assert.deepEqual([...LOAD], [70, 85]);
  assert.deepEqual([...FULL], [85, 95]);
  assert.equal(HEARTBEAT_MS, 60000);
  assert.equal(STALE_MS, 180000);
});

test("osOf / scriptFor per OS", () => {
  assert.equal(osOf("Darwin\n"), "mac");
  assert.equal(osOf("Darwin"), "mac");
  assert.equal(osOf("Linux\n"), "linux");
  assert.equal(osOf("Linux"), "linux");
  for (const bad of ["MINGW64_NT-10.0", "FreeBSD", "", "  ", "darwin", null, undefined, 5, {}]) assert.equal(osOf(bad), null, String(bad));
  assert.equal(scriptFor("mac"), SH_MAC);
  assert.equal(scriptFor("linux"), SH_LINUX);
  for (const bad of ["windows", "Darwin", "", null, undefined]) assert.equal(scriptFor(bad), null, String(bad));
});

test("scripts are POSIX sh text that announce their OS first", () => {
  assert.equal(typeof SH_MAC, "string");
  assert.equal(typeof SH_LINUX, "string");
  assert.notEqual(SH_MAC, SH_LINUX);
  assert.match(SH_MAC, /os=mac/);
  assert.match(SH_LINUX, /os=linux/);
  assert.doesNotMatch(SH_MAC, /os=linux/);
  assert.doesNotMatch(SH_LINUX, /os=mac/);
  for (const s of [SH_MAC, SH_LINUX]) assert.doesNotMatch(s, /typeperf|powershell/i); // Windows parts are not copied
});

test("parse: contract example", () => {
  const s = parse("os=mac\ncpu=12.5\ngpu=\nram=bad\ndisk=86\ndisk_total_kb=1000\nvol=1000|250||/\n");
  assert.equal(s.os, "mac");
  assert.equal(s.cpu, 12.5);
  assert.equal(s.gpu, null);
  assert.equal(s.ram, null);
  assert.equal(s.disk, 86);
  assert.equal(s.temp, null);
  assert.equal(s.watts, null);
  assert.equal(s.wattsFrom, null);
  assert.equal(s.more.diskTotal, 1024000);
  assert.deepEqual(s.more.disks, [{ mount: "/", label: null, kind: null, total: 1024000, free: 256000, system: true }]);
});

test("parse: a missing, empty or non-numeric value nulls only that figure", () => {
  const s = parse("os=linux\ncpu=10\nram=x\ndisk=\n");
  assert.equal(s.os, "linux");
  assert.equal(s.cpu, 10);
  assert.equal(s.ram, null);
  assert.equal(s.disk, null);
  assert.equal(s.gpu, null);
  assert.equal(s.temp, null);
  assert.equal(s.watts, null);
  assert.equal(s.more.ramTotal, null);
  assert.equal(s.more.uptime, null);
});

test("parse: partial output keeps what is there", () => {
  const s = parse("os=mac\ncpu=5\nram_used_kb=2048\nram_total_kb=4096\n");
  assert.equal(s.cpu, 5);
  assert.equal(s.more.ramUsed, 2048 * 1024);
  assert.equal(s.more.ramTotal, 4096 * 1024);
  assert.equal(s.disk, null);
  assert.equal(s.more.diskFree, null);
});

test("parse: no os line, empty text and non-strings", () => {
  assert.equal(parse("cpu=1").os, null);
  assert.equal(parse("os=mac").os, "mac");
  for (const bad of [null, undefined, 5, {}, [], ""]) {
    const s = parse(bad);
    assert.equal(s.os, null);
    for (const f of FIGURES) assert.equal(s[f], null, `${String(bad)} ${f}`);
  }
});

test("parse: lines without `=` or with an empty key are skipped, values are trimmed", () => {
  const s = parse("garbage\n=5\n  cpu = 33 \r\nram=\t40\t\n\n");
  assert.equal(s.cpu, 33);
  assert.equal(s.ram, 40);
});

test("parse: percentages clamp to 0..100", () => {
  const s = parse("cpu=150\ngpu=-4\nram=100.5\ndisk=0");
  assert.equal(s.cpu, 100);
  assert.equal(s.gpu, 0);
  assert.equal(s.ram, 100);
  assert.equal(s.disk, 0);
});

test("parse: sizes are bytes (kB x 1024, MB x 1024^2)", () => {
  const s = parse(
    "ram_used_kb=1\nram_total_kb=2\nswap_used_kb=3\nswap_total_kb=4\ndisk_total_kb=5\ndisk_free_kb=6\nvram_used_mb=7\nvram_total_mb=8\n",
  );
  assert.equal(s.more.ramUsed, 1024);
  assert.equal(s.more.ramTotal, 2048);
  assert.equal(s.more.swapUsed, 3072);
  assert.equal(s.more.swapTotal, 4096);
  assert.equal(s.more.diskTotal, 5120);
  assert.equal(s.more.diskFree, 6144);
  assert.equal(s.more.vramUsed, 7 * 1048576);
  assert.equal(s.more.vramTotal, 8 * 1048576);
});

test("parse: descriptive fields", () => {
  const s = parse("cpu_name=Apple M5\ncpu_mhz=3200\ncores=8\ndisk_kind=SSD\nuptime=3600\ngpu_name=GPU X\ngpu_mhz=1400\n");
  assert.equal(s.more.cpuName, "Apple M5");
  assert.equal(s.more.cpuMHz, 3200);
  assert.equal(s.more.diskKind, "SSD");
  assert.equal(s.more.uptime, 3600);
  assert.equal(s.more.gpuName, "GPU X");
  assert.equal(s.more.gpuMHz, 1400);
  assert.equal(parse("disk_kind=HDD").more.diskKind, "HDD");
  assert.equal(parse("").more.cpuName, null);
});

test("parse: temp is the first of cpu_temp, zone_temp, gpu_temp", () => {
  const all = parse("cpu_temp=50\nzone_temp=60\ngpu_temp=70");
  assert.equal(all.temp, 50);
  assert.equal(all.tempFrom, "CPU");
  const zone = parse("zone_temp=60\ngpu_temp=70");
  assert.equal(zone.temp, 60);
  assert.equal(zone.tempFrom, "CPU");
  const gpu = parse("gpu_temp=70");
  assert.equal(gpu.temp, 70);
  assert.equal(gpu.tempFrom, "GPU");
  const none = parse("cpu_temp=bad");
  assert.equal(none.temp, null);
  assert.equal(none.tempFrom, null);
  assert.equal(parse("cpu_temp=bad\ngpu_temp=70").temp, 70);
});

test("parse: watts is the sum of CPU and GPU power, named by what was there", () => {
  const both = parse("cpu_power=4.5\ngpu_power=1\n");
  assert.equal(both.watts, 5.5);
  assert.equal(both.wattsFrom, "CPU+GPU");
  assert.equal(both.cpuW, 4.5);
  assert.equal(both.gpuW, 1);
  const cpu = parse("cpu_power=4.5");
  assert.equal(cpu.watts, 4.5);
  assert.equal(cpu.wattsFrom, "CPU");
  const gpu = parse("gpu_power=2");
  assert.equal(gpu.watts, 2);
  assert.equal(gpu.wattsFrom, "GPU");
  const none = parse("cpu_power=x");
  assert.equal(none.watts, null);
  assert.equal(none.wattsFrom, null);
});

test("parse: disks sort with / first (system), then by mount; kind and sizes per volume", () => {
  const s = parse(
    "vol=1000|250||/Volumes/b\nvol=2000|500|SSD|/\nvol=10|5|HDD|/Volumes/a\n",
  );
  assert.deepEqual(s.more.disks, [
    { mount: "/", label: null, kind: "SSD", total: 2000 * 1024, free: 500 * 1024, system: true },
    { mount: "/Volumes/a", label: null, kind: "HDD", total: 10 * 1024, free: 5 * 1024, system: false },
    { mount: "/Volumes/b", label: null, kind: null, total: 1000 * 1024, free: 250 * 1024, system: false },
  ]);
});

test("parse: a vol mount is kept as it came (spaces)", () => {
  const s = parse("vol=100|50||/Volumes/My Disk\n");
  assert.equal(s.more.disks[0].mount, "/Volumes/My Disk");
});

test("parse: no vol lines gives no disks", () => {
  const d = parse("cpu=1").more.disks;
  assert.ok(d === null || d.length === 0);
});

test("parse: a macmon line that is not JSON leaves the key=value figures", () => {
  const s = parse("os=mac\ncpu=12\nram=40\nmacmon=not json at all\n");
  assert.equal(s.cpu, 12);
  assert.equal(s.ram, 40);
  assert.equal(s.watts, null);
});

test("parse: macmon JSON power: sys_power is `system`, else all_power is `chip`", () => {
  const sys = parse('os=mac\ncpu_power=1\nmacmon={"sys_power":12.5,"all_power":7}\n');
  assert.equal(sys.watts, 12.5);
  assert.equal(sys.wattsFrom, "system");
  const chip = parse('os=mac\nmacmon={"all_power":7}\n');
  assert.equal(chip.watts, 7);
  assert.equal(chip.wattsFrom, "chip");
});

test("level: contract boundaries (load)", () => {
  assert.equal(level(69.4), null);
  assert.equal(level(69.5), "warning");
  assert.equal(level(70), "warning");
  assert.equal(level(84.4), "warning");
  assert.equal(level(84.5), "error");
  assert.equal(level(85), "error");
  assert.equal(level(100), "error");
  assert.equal(level(0), null);
  assert.equal(level(69, "load"), null);
});

test("level: disk boundaries", () => {
  assert.equal(level(84, "disk"), null);
  assert.equal(level(84.4, "disk"), null);
  assert.equal(level(85, "disk"), "warning");
  assert.equal(level(94, "disk"), "warning");
  assert.equal(level(94.4, "disk"), "warning");
  assert.equal(level(95, "disk"), "error");
});

test("level: not a finite number is null", () => {
  for (const bad of [null, undefined, NaN, Infinity, -Infinity, "90", {}, []]) {
    assert.equal(level(bad), null, String(bad));
    assert.equal(level(bad, "disk"), null, String(bad));
  }
});

test("fresh: under 3 minutes old", () => {
  assert.equal(fresh({ at: 1000 }, 1000), true);
  assert.equal(fresh({ at: 1000 }, 180999), true);
  assert.equal(fresh({ at: 1000 }, 181000), false);
  assert.equal(fresh({ at: 1000 }, 999999), false);
  for (const bad of [null, undefined, {}, { at: "1" }, { at: NaN }, { at: null }, 5]) assert.equal(fresh(bad, 1000), false, String(bad));
});

test("same: compares what the row draws", () => {
  const a = { os: "mac", failed: false, cpu: 12.4, gpu: 3, ram: 50, disk: 80, temp: 55, watts: 10 };
  assert.equal(same(a, { ...a, cpu: 12.2 }), true);
  assert.equal(same({ ...a, cpu: 12.4 }, { ...a, cpu: 12.6 }), false);
  assert.equal(same(a, { ...a, os: "linux" }), false);
  assert.equal(same(a, { ...a, failed: true }), false);
  for (const f of ["gpu", "ram", "disk", "temp", "watts"]) assert.equal(same(a, { ...a, [f]: a[f] + 2 }), false, f);
});

test("same: a missing or non-finite figure equals null; unrelated fields are ignored", () => {
  assert.equal(same({ os: "mac", failed: false, cpu: 1 }, { os: "mac", failed: false, cpu: 1, gpu: null }), true);
  assert.equal(same({ cpu: NaN, failed: false }, { cpu: null, failed: false }), true);
  assert.equal(same({ cpu: "5", failed: false }, { failed: false }), true);
  assert.equal(same({ cpu: 1, failed: false }, { failed: false }), false);
  assert.equal(same({ cpu: 1, failed: false, at: 1, more: { cpuName: "a" } }, { cpu: 1, failed: false, at: 99, more: { cpuName: "b" } }), true);
});

test("same: non-objects are the same only as each other", () => {
  assert.equal(same(null, null), true);
  assert.equal(same(undefined, undefined), true);
  assert.equal(same(null, {}), false);
  assert.equal(same({}, null), false);
  assert.equal(same(undefined, { failed: false }), false);
});

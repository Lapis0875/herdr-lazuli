// What each machine is asked for its stats, and how the answer becomes numbers; the row's warning
// levels and freshness.
// Pure: no herdr imports, no clock (the caller passes `now`).
// Portions copied from herdr-powertools (https://github.com/stefanoginella/herdr-powertools,
// commit 2b4ec19), packages/machine-stats/mods/machine-stats/parse.js, Copyright 2026 Stefano
// Ginella, Apache License 2.0; modified for lazuli: split into one script per OS, Windows parts
// left out, `osFromUname` → `osOf` and `parseSh` → `parse`, a non-string answer and a figure that
// is not a finite number read as null, `level`, `fresh` and `same` added.

/** Command that reports the host OS ("Darwin" or "Linux"). */
export const UNAME = "uname -s";

/**
 * macOS: POSIX sh script printing key=value lines; run as `sh -c <script> sh [full]`. Uses
 * macmon (optional, `brew install macmon`) when installed; without it, iostat/ioreg/vm_stat run
 * with no temperature or power. Passing `full` as `$1` on a machine's first read adds the CPU
 * name and disk kinds.
 */
export const SH_MAC = String.raw`
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/sbin"
full=$1
disk() { df -kP "$1" 2>/dev/null | awk 'NR==2{gsub("%","",$5); if ($5 != "") print "disk="$5; printf "disk_total_kb=%.0f\ndisk_free_kb=%.0f\n", $2, $4}'; }
  echo os=mac
  if [ -d /System/Volumes/Data ]; then vol=/System/Volumes/Data; else vol=/; fi
  if [ "$full" = full ]; then
    printf 'cpu_name=%s\n' "$(sysctl -n machdep.cpu.brand_string 2>/dev/null)"
    diskutil info "$vol" 2>/dev/null | awk -F': *' '/Solid State/{print "disk_kind=" ($2 ~ /Yes/ ? "SSD" : "HDD"); exit}'
  fi
  sysctl -n kern.boottime 2>/dev/null | awk -v now="$(date +%s)" '{gsub(",", "", $4); if ($4 > 0) printf "uptime=%.0f\n", now - $4}'
  if command -v macmon >/dev/null 2>&1; then
    echo "macmon=$(macmon pipe -s 1 -i 400 2>/dev/null | head -1)"
  else
    iostat -n 0 -c 2 -w 1 2>/dev/null | awk 'END{if (NF >= 3) print "cpu="$1+$2}'
    ioreg -r -d 1 -c IOAccelerator 2>/dev/null | sed -n 's/.*"Device Utilization %"=\([0-9]*\).*/gpu=\1/p' | head -1
    vm_stat 2>/dev/null | awk -v ps="$(sysctl -n hw.pagesize)" -v mem="$(sysctl -n hw.memsize)" '
      /Pages active/{a=$3} /Pages wired down/{w=$4} /occupied by compressor/{c=$5}
      END{if (mem > 0) printf "ram=%.1f\nram_used_kb=%.0f\nram_total_kb=%.0f\n", 100*(a+w+c)*ps/mem, (a+w+c)*ps/1024, mem/1024}'
    sysctl -n vm.swapusage 2>/dev/null | awk '{t=$3; u=$6; sub("M", "", t); sub("M", "", u); if (t > 0) printf "swap_used_kb=%.0f\nswap_total_kb=%.0f\n", u*1024, t*1024}'
  fi
  disk "$vol"
  # Every local volume: the data volume (shown as /) and each /dev disk under /Volumes. Only local
  # volumes are asked, picked from mount's list (which asks no volume): a network share that
  # stopped answering would block df, and the whole read with it. APFS volumes of one container
  # share its space, so one stands for it (the data volume for its own: Recovery, say, is left
  # out). Which container is told by its name ("disk3" of /dev/disk3s5), not by equal sizes: two
  # reads of a busy disk's free space differ. A volume's name can hold anything but a newline
  # ("slot|one", "a  b", "Backup (old)", "end|", "new\name"): a line of mount's list is
  # "<device> on <path> (<options>)", cut at its ends, and the name is never split, never given
  # to echo (which reads "\n" as a newline) and never read back from df.
  # The list comes as two lines a volume: its container (or its device), then its path. What is
  # mounted last on a path is what is seen there: a volume a share was mounted over isn't asked.
  seen=" "
  while IFS= read -r key && IFS= read -r m; do
    case "$seen" in *" $key "*) continue;; esac
    set -- $(df -kP "$m" 2>/dev/null | awk 'NR==2 && $1 ~ /^\/dev\// {print $2, $4}')
    [ $# -eq 2 ] || continue
    seen="$seen$key "
    k=
    if [ "$full" = full ]; then
      k=$(diskutil info "$m" 2>/dev/null | awk -F': *' '/Solid State/{print ($2 ~ /Yes/) ? "SSD" : "HDD"; exit}')
    fi
    [ "$m" = "$vol" ] && m=/
    printf 'vol=%s|%s|%s|%s\n' "$1" "$2" "$k" "$m"
  done <<VOLS
$(mount 2>/dev/null | awk -v vol="$vol" -v n=0 '/ on \/.* \([^()]*\)$/ {
  o=$0; sub(/^.* \(/, ", ", o); sub(/\)$/, ",", o)
  m=$0; sub(/ \([^()]*\)$/, "", m); d=""
  if ($0 ~ /^\/dev\/[^ ]* on \//) {
    sub(/^\/dev\/[^ ]* on /, "", m)
    if (o ~ /, local,/ && (m == vol || m ~ /^\/Volumes\//)) { d=$1; sub(/^\/dev\//, "", d); if (o ~ /^, apfs,/) sub(/s[0-9]+(s[0-9]+)?$/, "", d) }
  } else sub(/^.* on \//, "/", m)
  if (!(m in at)) at[m]=n++
  key[at[m]]=d; path[at[m]]=m
} END {
  print ((vol in at) && key[at[vol]] != "" ? key[at[vol]] : "-"); print vol
  for (i=0; i<n; i++) if (key[i] != "" && path[i] != vol) { print key[i]; print path[i] }
}')
VOLS
`;

/**
 * Linux: POSIX sh script printing key=value lines; run as `sh -c <script> sh [full]`. Every read
 * is guarded so an empty or missing file prints nothing for its key and the script goes on.
 * Passing `full` as `$1` on a machine's first read adds the CPU name and disk kind.
 */
export const SH_LINUX = String.raw`
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/sbin"
full=$1
disk() { df -kP "$1" 2>/dev/null | awk 'NR==2{gsub("%","",$5); if ($5 != "") print "disk="$5; printf "disk_total_kb=%.0f\ndisk_free_kb=%.0f\n", $2, $4}'; }
milli() { [ -r "$2" ] && awk -v k="$1" 'NF && $1 ~ /^-?[0-9]+$/ {printf "%s=%.1f\n", k, $1/1000; exit}' "$2" 2>/dev/null; }
nv() {
  command -v nvidia-smi >/dev/null 2>&1 || return 0
  nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,power.draw,name,clocks.gr,memory.used,memory.total --format=csv,noheader,nounits 2>/dev/null \
    | head -1 | awk -F', *' 'NF>=7 {print "gpu="$1; print "gpu_temp="$2; print "gpu_power="$3; print "gpu_name="$4; print "gpu_mhz="$5; print "vram_used_mb="$6; print "vram_total_mb="$7}'
}
  echo os=linux
  cpus() { awk '/^cpu/{printf "%s %.0f %.0f\n", $1, $2+$3+$4+$5+$6+$7+$8+$9, $5+$6}' /proc/stat 2>/dev/null; }
  rapl=/sys/class/powercap/intel-rapl:0/energy_uj
  # CPU power only when this account can read the counter already: most distributions keep it
  # root-only, and the mod doesn't change that (docs/machine-stats.md, "Linux CPU power").
  energy() { [ -r "$rapl" ] && cat "$rapl"; }
  s1=$(cpus); e1=$(energy 2>/dev/null)
  sleep 1
  s2=$(cpus); e2=$(energy 2>/dev/null)
  # The whole CPU ("cpu") and each core ("cpu0"...), from the two samples. The list is joined with
  # "sep": BusyBox awk reads "c (...)" as a call of a function c, and gave no cores at all.
  printf '%s\n%s\n' "$s1" "$s2" | awk 'NF==3 {
    if (!($1 in t)) { t[$1]=$2; i[$1]=$3; next }
    dt=$2-t[$1]; di=$3-i[$1]; v=(dt>0) ? 100*(dt-di)/dt : 0
    if ($1 == "cpu") { if (dt>0) printf "cpu=%.1f\n", v } else { c=c sep sprintf("%.0f", v); sep="," }
  } END { if (c != "") print "cores="c }'
  cat /sys/devices/system/cpu/cpu[0-9]*/cpufreq/scaling_cur_freq 2>/dev/null \
    | awk '$1>0 {s+=$1; n++} END{if (n) printf "cpu_mhz=%.0f\n", s/n/1000}' | grep . \
    || awk -F': *' '/^cpu MHz/{s+=$2; n++} END{if (n) printf "cpu_mhz=%.0f\n", s/n}' /proc/cpuinfo 2>/dev/null
  awk '{printf "uptime=%.0f\n", $1}' /proc/uptime 2>/dev/null
  if [ "$full" = full ]; then
    awk -F': *' '/^(model name|Model)/{print "cpu_name="$2; exit}' /proc/cpuinfo 2>/dev/null
    dev=$(df -P / 2>/dev/null | awk 'NR==2{print $1}')
    b=$(basename "$(readlink -f "$dev" 2>/dev/null || echo "$dev")")
    for f in "/sys/class/block/$b/queue/rotational" "/sys/class/block/$b/../queue/rotational"; do
      [ -r "$f" ] && { awk '{print "disk_kind=" ($1 == "1" ? "HDD" : "SSD")}' "$f"; break; }
    done
  fi
  echo "$e1 $e2" | awk 'NF==2 && $2>=$1 {printf "cpu_power=%.1f\n", ($2-$1)/1e6}'
  awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} /^SwapTotal:/{st=$2} /^SwapFree:/{sf=$2}
    END{if (t) printf "ram=%.1f\nram_used_kb=%.0f\nram_total_kb=%.0f\n", 100*(1-a/t), t-a, t; if (st > 0) printf "swap_used_kb=%.0f\nswap_total_kb=%.0f\n", st-sf, st}' /proc/meminfo 2>/dev/null
  for h in /sys/class/hwmon/hwmon*; do
    case "$(cat "$h/name" 2>/dev/null)" in
      coretemp|k10temp|zenpower|cpu_thermal|soc_thermal) milli cpu_temp "$h/temp1_input" && break;;
    esac
  done
  milli zone_temp /sys/class/thermal/thermal_zone0/temp
  disk /
  # Every local disk: /dev devices, no loop (snaps), nothing under /boot, each device once, and
  # only where it is mounted on a folder (in a container the host's disk is mounted on single
  # files, /etc/hosts say). The mounts come from /proc/mounts and only those are asked: df with
  # no paths asks every mount, and an NFS or CIFS one that stopped answering would block it, and
  # the whole read with it. What is mounted last on a path is what is seen there: a disk a
  # share was mounted over isn't asked either. A mount's name can hold anything but a newline:
  # it is kept as /proc/mounts has it (its \040 for a space undone), never split, never given
  # to echo (which reads "\n" as a newline) and never read back from df (which prints a tab as "?").
  seen=" "
  while IFS= read -r m; do
    [ -d "$m" ] || continue
    set -- $(df -kP "$m" 2>/dev/null | awk 'NR==2 && $1 ~ /^\/dev\// && $1 !~ /^\/dev\/loop/ {print $1, $2, $4}')
    [ $# -eq 3 ] || continue
    case "$seen" in *" $1 "*) continue;; esac
    seen="$seen$1 "
    b=$(basename "$(readlink -f "$1" 2>/dev/null || echo "$1")"); k=
    for f in "/sys/class/block/$b/queue/rotational" "/sys/class/block/$b/../queue/rotational"; do
      [ -r "$f" ] && { k=$(awk '{print ($1 == "1") ? "HDD" : "SSD"}' "$f"); break; }
    done
    printf 'vol=%s|%s|%s|%s\n' "$2" "$3" "$k" "$m"
  done <<MOUNTS
$(awk -v n=0 '{ if (!($2 in at)) at[$2]=n++; dev[at[$2]]=$1; path[at[$2]]=$2 }
END { for (i=0; i<n; i++) if (dev[i] ~ /^\/dev\// && dev[i] !~ /^\/dev\/loop/ && path[i] !~ /^\/boot(\/|$)/) {
  m=path[i]; gsub(/\\040/, " ", m); gsub(/\\011/, "\t", m); gsub(/\\134/, "\\", m); print m
} }' /proc/mounts 2>/dev/null)
MOUNTS
  nv
`;

/** Warning and error percentage thresholds for load (CPU, GPU, RAM). */
export const LOAD = Object.freeze([70, 85]);

/** Warning and error percentage thresholds for disk usage. */
export const FULL = Object.freeze([85, 95]);

/** Interval (ms) between periodic collector heartbeats. */
export const HEARTBEAT_MS = 60000;

/** Age (ms) at which a sample is considered stale and no longer shown. */
export const STALE_MS = 180000;

const KB = 1024;
const MB = 1024 ** 2;
const ROW_KEYS = ["cpu", "gpu", "ram", "disk", "temp", "watts"];

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const first = (...pairs) => pairs.find(([v]) => v != null) ?? [null, null];
const clamp = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : null);
const bytes = (v, unit) => {
  const n = num(v);
  return n == null ? null : n * unit;
};
const list = (v) => (v ? String(v).split(",").map(num).filter((n) => n != null).map(clamp) : null);
const name = (v) => (v && String(v).trim() && !/^\[?N\/A\]?$/i.test(String(v).trim()) ? String(v).trim() : null);
const kind = (v) => (/^(SSD|SCM)$/i.test(v ?? "") ? "SSD" : /^HDD$/i.test(v ?? "") ? "HDD" : null);
const round = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

const emptyMore = () => ({
  cpuName: null, cpuMHz: null, cores: null, clusters: null,
  gpuName: null, gpuMHz: null, vramUsed: null, vramTotal: null, gpuMem: null,
  ramUsed: null, ramTotal: null, swapUsed: null, swapTotal: null,
  diskTotal: null, diskFree: null, diskKind: null, disks: null, uptime: null,
});

const sortDisks = (disks, system) => (disks.length
  ? disks.map((d) => ({ ...d, system: d.mount === system }))
    .sort((a, b) => (a.system ? -1 : b.system ? 1 : a.mount.localeCompare(b.mount)))
  : null);

function parts(cpuW, gpuW) {
  const named = [[cpuW, "CPU"], [gpuW, "GPU"]].filter(([v]) => v != null);
  if (!named.length) return [null, null];
  return [named.reduce((a, [v]) => a + v, 0), named.map(([, n]) => n).join("+")];
}

/** `uname -s` output to an OS: "mac", "linux", or null. */
export function osOf(unameText) {
  if (typeof unameText !== "string") return null;
  const s = unameText.trim();
  if (/^Darwin/.test(s)) return "mac";
  if (/^Linux/.test(s)) return "linux";
  return null;
}

/** Return the collector script for a recognized OS ("mac" or "linux"), or null. */
export function scriptFor(os) {
  if (os === "mac") return SH_MAC;
  if (os === "linux") return SH_LINUX;
  return null;
}

/** Parse the collector script's key=value output into a Stat object. */
export function parse(text) {
  const raw = typeof text === "string" ? text : "";
  const kv = Object.create(null);
  const vols = [];
  for (const line of raw.split("\n")) {
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim();
    if (!key) continue;
    if (key !== "vol") { kv[key] = line.slice(i + 1).trim(); continue; }
    const [total, free, k, ...mount] = line.slice(i + 1).split("|");
    if (num(total) > 0 && mount.length) {
      vols.push({
        mount: mount.join("|"), label: null, kind: kind(k),
        total: num(total) * KB, free: (num(free) ?? 0) * KB,
      });
    }
  }
  const out = {
    os: kv.os === "mac" || kv.os === "linux" ? kv.os : null,
    cpu: clamp(num(kv.cpu)), gpu: clamp(num(kv.gpu)), ram: clamp(num(kv.ram)), disk: clamp(num(kv.disk)),
    temp: null, tempFrom: null, watts: null, wattsFrom: null,
    cpuW: num(kv.cpu_power), gpuW: num(kv.gpu_power),
    more: null,
  };
  const more = {
    ...emptyMore(),
    cpuName: name(kv.cpu_name), cpuMHz: num(kv.cpu_mhz), cores: list(kv.cores),
    gpuName: name(kv.gpu_name), gpuMHz: num(kv.gpu_mhz),
    vramUsed: bytes(kv.vram_used_mb, MB), vramTotal: bytes(kv.vram_total_mb, MB),
    ramUsed: bytes(kv.ram_used_kb, KB), ramTotal: bytes(kv.ram_total_kb, KB),
    swapUsed: bytes(kv.swap_used_kb, KB), swapTotal: bytes(kv.swap_total_kb, KB),
    diskTotal: bytes(kv.disk_total_kb, KB), diskFree: bytes(kv.disk_free_kb, KB),
    diskKind: kind(kv.disk_kind), disks: sortDisks(vols, "/"), uptime: num(kv.uptime),
  };
  out.more = more;
  let temp = first([num(kv.cpu_temp), "CPU"], [num(kv.zone_temp), "CPU"], [num(kv.gpu_temp), "GPU"]);
  let watts = parts(out.cpuW, out.gpuW);
  if (typeof kv.macmon === "string" && kv.macmon) {
    try {
      const j = JSON.parse(kv.macmon);
      if (isObj(j)) {
        const cpuPct = num(j.cpu_usage_pct);
        if (cpuPct != null) out.cpu = clamp(cpuPct * 100);
        if (Array.isArray(j.gpu_usage)) {
          const gpuPct = num(j.gpu_usage[1]);
          if (gpuPct != null) out.gpu = clamp(gpuPct * 100);
        }
        const ramTotal = num(j.memory?.ram_total);
        const ramUsage = num(j.memory?.ram_usage);
        if (ramTotal > 0 && ramUsage != null) out.ram = clamp((100 * ramUsage) / ramTotal);
        temp = first([num(j.temp?.cpu_temp_avg), "CPU"], [num(j.temp?.gpu_temp_avg), "GPU"]);
        watts = first([num(j.sys_power), "system"], [num(j.all_power), "chip"]);
        out.cpuW = num(j.cpu_power);
        out.gpuW = num(j.gpu_power);
        const tiers = Array.isArray(j.cpu_tiers)
          ? j.cpu_tiers.map((x) => [x?.label, x?.freq_mhz, x?.cores])
          : [
            ["P", j.pcpu_freq_mhz ?? j.pcpu_usage?.[0], j.pcpu_cores],
            ["E", j.ecpu_freq_mhz ?? j.ecpu_usage?.[0], j.ecpu_cores],
          ];
        const clusters = tiers
          .filter(([, , cores]) => Array.isArray(cores) && cores.length)
          .map(([label, mhz, cores]) => ({
            label: String(label ?? "?"),
            mhz: num(mhz),
            cores: cores.map((c) => num(c?.scaled_ratio ?? c?.active_ratio)).filter((r) => r != null).map((r) => clamp(r * 100)),
          }))
          .sort((a, b) => (a.label === "P" ? -1 : b.label === "P" ? 1 : 0));
        if (clusters.length) more.clusters = clusters;
        more.gpuMHz = num(j.gpu_freq_mhz ?? j.gpu_usage?.[0]);
        more.gpuMem = num(j.gpu_mem_in_use);
        if (ramTotal > 0) { more.ramUsed = ramUsage; more.ramTotal = ramTotal; }
        const swapTotal = num(j.memory?.swap_total);
        if (swapTotal > 0) { more.swapUsed = num(j.memory?.swap_usage); more.swapTotal = swapTotal; }
        const up = num(j.uptime);
        if (up != null) more.uptime = up;
      }
    } catch { /* a cut line: keep what the rest said */ }
  }
  out.temp = temp[0];
  out.tempFrom = temp[1];
  out.watts = watts[0];
  out.wattsFrom = watts[1];
  return out;
}

/** Severity state key ("warning" | "error") or null for a load or disk percentage. */
export function level(value, kind = "load") {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const marks = kind === "disk" ? FULL : LOAD;
  const n = Math.round(value);
  if (n >= marks[1]) return "error";
  if (n >= marks[0]) return "warning";
  return null;
}

/** True when `sample` has a finite `at` younger than `STALE_MS` at `now`. */
export function fresh(sample, now) {
  return isObj(sample)
    && typeof sample.at === "number" && Number.isFinite(sample.at)
    && typeof now === "number" && Number.isFinite(now)
    && now - sample.at < STALE_MS;
}

/** True when two samples draw the same row (os, failed, and rounded headline figures). */
export function same(a, b) {
  if (!isObj(a) || !isObj(b)) return !isObj(a) && !isObj(b);
  if ((a.os ?? null) !== (b.os ?? null)) return false;
  if ((a.failed === true) !== (b.failed === true)) return false;
  for (const k of ROW_KEYS) {
    if (round(a[k]) !== round(b[k])) return false;
  }
  return true;
}

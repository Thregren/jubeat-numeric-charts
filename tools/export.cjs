#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { parseArgs } = require("node:util");
const { DIFFICULTIES, convert, formatSong, singleLine } = require("./lib/export.js");
const versions = require("./lib/versions.json");

const usage = [
  "node tools/export.cjs --library <统一歌曲库> --out <新输出目录>",
  "node tools/export.cjs --song <曲目目录或 song.json> --out <输出文件.txt>",
  "node tools/export.cjs --chart <谱面.mc> [--events <精确事件.json>] [--difficulty EXT] --out <输出文件.txt>",
].join("\n");

const readJson = file => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\ufeff/, ""));
const sha256 = value => createHash("sha256").update(value).digest("hex");
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const dirs = root => fs.readdirSync(root, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith("."))
  .map(entry => entry.name).sort(compare);

function filenamePart(value, byteLimit) {
  const safe = singleLine(value).normalize("NFC")
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, "_").replace(/^[. ]+|[. ]+$/g, "");
  let result = "";
  let bytes = 0;
  for (const char of safe) {
    bytes += Buffer.byteLength(char);
    if (bytes > byteLimit) break;
    result += char;
  }
  return result.replace(/[. ]+$/g, "");
}

function songAsset(dir, name) {
  const fullPath = path.resolve(dir, name);
  const relative = path.relative(dir, fullPath);
  if (path.isAbsolute(relative) || relative.split(path.sep)[0] === "..") {
    throw new Error(`谱面资源路径超出曲目目录：${name}`);
  }
  return fullPath;
}

function readSong(directory, grouping = {}) {
  const metadata = readJson(path.join(directory, "song.json"));
  const song = {
    title: singleLine(metadata.title) || path.basename(directory),
    artist: singleLine(metadata.artist),
    version: grouping.version || singleLine(metadata.version),
    category: grouping.category || singleLine(metadata.category),
  };
  if (!metadata.charts || typeof metadata.charts !== "object" || Array.isArray(metadata.charts)) {
    throw new Error("song.json 缺少 charts 对象");
  }
  const entries = {};
  for (const code of DIFFICULTIES) {
    const descriptor = metadata.charts[code];
    if (!descriptor) continue;
    if (descriptor.playable === false && descriptor.notes === 0) {
      entries[code] = { missing: "源曲库的此难度为无音符占位。" };
      continue;
    }
    const chartPath = [
      descriptor.malody, descriptor.path, `charts/${code}.mc`,
      descriptor.file, `charts/${code}.json`,
    ].filter(name => typeof name === "string" && name)
      .map(name => songAsset(directory, name)).find(name => fs.existsSync(name));
    if (!chartPath) throw new Error(`${code} 已登记，但找不到谱面文件`);
    const eventsPath = path.join(directory, "charts", `${code}.events.json`);
    try {
      entries[code] = {
        ...convert(readJson(chartPath), fs.existsSync(eventsPath) ? () => readJson(eventsPath) : undefined),
        level: singleLine(descriptor.levelDisplay || descriptor.level),
      };
    } catch (error) {
      throw new Error(`${code}：${error.message}`, { cause: error });
    }
  }
  return { song, entries };
}

function makeRecord(song, entries, file, text) {
  const difficulties = {};
  for (const code of DIFFICULTIES) {
    const entry = entries[code];
    difficulties[code] = entry?.memo ? {
      level: entry.level, bpm: entry.bpm, heads: entry.heads, holds: entry.holds,
      measures: entry.memo.measures.length, source: entry.source, barlines: entry.memo.barlineSource,
    } : null;
  }
  return { ...song, file, sha256: sha256(text), difficulties };
}

function exportLibrary(root, out) {
  if (fs.existsSync(out)) throw new Error(`输出目录已存在：${out}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const stage = fs.mkdtempSync(path.join(path.dirname(out), ".memo-"));
  const records = [];
  const counts = { songs: 0, charts: 0, missing: 0, incomplete: 0, sources: {} };
  const index = { format: "jubeat-numeric-charts-v2", order: DIFFICULTIES, counts, versions: [], songs: records };
  try {
    const available = dirs(root).filter(version => version !== "自制谱");
    const order = versions.order;
    const ordered = [...order.filter(version => available.includes(version)), ...available.filter(version => !order.includes(version))];
    for (const version of ordered) {
      if (filenamePart(version, 120) !== version) throw new Error(`版本目录名不适合打包：${version}`);
      const versionRoot = path.join(root, version);
      const group = { version, label: versions.display[version] || version, songs: 0, charts: 0, missing: 0 };
      for (const category of dirs(versionRoot)) {
        const categoryRoot = path.join(versionRoot, category);
        for (const directory of dirs(categoryRoot)) {
          const relative = [version, category, directory].join("/");
          const input = path.join(root, relative);
          if (!fs.existsSync(path.join(input, "song.json"))) continue;
          try {
            const { song, entries } = readSong(input, { version, category });
            const title = filenamePart(song.title, 108) || "jubeat";
            const artist = filenamePart(song.artist, 56);
            const label = [title, artist].filter(Boolean).join(" - ");
            const id = sha256(relative.normalize("NFC")).slice(0, 12);
            const reserved = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])\./i.test(label);
            const file = `${version}/${reserved ? "_" : ""}${label} [${id}].txt`;
            const text = formatSong(song, entries);
            const target = path.join(stage, file);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, text, { flag: "wx" });
            records.push(makeRecord(song, entries, file, text));
            const generated = Object.values(entries).filter(entry => entry.memo);
            const nCharts = generated.length;
            group.songs++;
            group.charts += nCharts;
            group.missing += DIFFICULTIES.length - nCharts;
            if (nCharts !== DIFFICULTIES.length) counts.incomplete++;
            for (const { source } of generated) counts.sources[source] = (counts.sources[source] || 0) + 1;
          } catch (error) {
            throw new Error(`${relative}：${error.message}`, { cause: error });
          }
        }
      }
      if (!group.songs) continue;
      index.versions.push(group);
      counts.songs += group.songs;
      counts.charts += group.charts;
      counts.missing += group.missing;
      console.log(`${version}  ${group.songs} 首 / ${group.charts} 张 / ${group.missing} 个缺位`);
    }
    if (!records.length) throw new Error("没有找到 版本/分类/曲目/song.json");
    fs.writeFileSync(path.join(stage, "index.json"), JSON.stringify(index, null, 2) + "\n");
    if (fs.existsSync(out)) throw new Error(`输出目录已存在：${out}`);
    fs.renameSync(stage, out);
    console.log(JSON.stringify(counts));
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

function main() {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean" }, library: { type: "string" }, song: { type: "string" },
      chart: { type: "string" }, out: { type: "string" }, events: { type: "string" },
      difficulty: { type: "string" },
    },
  });
  const { library, song, chart, events, difficulty = "EXT" } = values;
  if (values.help) return console.log(usage);
  if ([library, song, chart].filter(Boolean).length !== 1 || !values.out || !DIFFICULTIES.includes(difficulty)
    || (!chart && (events || values.difficulty))) throw new Error(usage);

  const out = path.resolve(values.out);
  if (library) return exportLibrary(path.resolve(library), out);
  let text;
  if (song) {
    const input = path.resolve(song);
    const dir = path.basename(input) === "song.json" ? path.dirname(input) : input;
    const { song: metadata, entries } = readSong(dir);
    text = formatSong(metadata, entries);
  } else {
    const data = readJson(chart);
    const entry = convert(data, events ? () => readJson(events) : undefined);
    const metadata = data.meta.song || {};
    if (entry.source === "chart-fallback") console.error("精确事件不可用，已按兼容谱面生成。");
    text = formatSong({ title: metadata.title || path.parse(chart).name, artist: metadata.artist }, {
      [difficulty]: { ...entry, level: singleLine(data.meta.level) },
    });
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text, { flag: "wx" });
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

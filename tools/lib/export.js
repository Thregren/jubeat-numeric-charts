"use strict";

const Core = require("./core.js");
const Memo = require("./memo-generator.js");

const DIFFICULTIES = ["EXT", "ADV", "BSC"];
const BOM = "\ufeff";
const singleLine = value => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

function convert(chart, readEvents) {
  const parsed = Core.parseNotes(Core.validateChart(chart));
  if (!parsed.notes.length) throw new Error("谱面没有可击打的音符");

  let source = "chart";
  let memo;
  if (readEvents) {
    source = "chart-fallback";
    try {
      const events = readEvents();
      const exact = Memo.create(chart, { events });
      if (exact.originStatus === "arcade" && Memo.playbackNumbers(exact, parsed.notes, 2 / events.tick_hz)) {
        memo = exact;
        source = "events";
      }
    } catch {
      // Same optional sidecar fallback as the viewer's MEMO panel.
    }
  }

  if (!memo) {
    memo = Memo.create(chart);
    if (!Memo.playbackNumbers(memo, parsed.notes)) {
      throw new Error("数字谱与兼容谱面按键或时刻不一致");
    }
  }
  const holds = parsed.notes.filter(note => note.endT != null).length;
  return {
    memo, source, heads: parsed.notes.length, holds,
    bpm: Core.formatBpm(parsed.timeEvents, parsed.baseBpm),
  };
}

function formatSong(song, entries) {
  const lines = [
    singleLine(song.title) || "jubeat",
    singleLine(song.artist) || "艺术家未知",
    [song.version, song.category].map(singleLine).filter(Boolean).join(" / "),
    "",
    "每小节从①重新编号，同时出现的键位使用同一个编号。",
    "每条节奏横栏为一拍，括号标出不足一拍的长度。",
    "－表示空位。同一节奏位置内的多个编号按先后排列。",
    "长押头尾按各自小节编号，以相同的 #编号 配对。",
  ];
  for (const code of DIFFICULTIES) {
    const entry = entries[code];
    lines.push("", `=== ${code} ===`);
    if (!entry?.memo) {
      lines.push(entry?.missing || "未提供此难度的谱面。");
      continue;
    }
    const level = singleLine(entry.level);
    lines.push(level ? `等级 ${level}` : "等级未知", `BPM ${entry.bpm}`);
    if (entry.memo.barlineSource === "four-beat") lines.push("小节线按每四拍划分。");
    for (const measure of entry.memo.measures) {
      lines.push("", `[${measure.number}]`, Memo.formatMeasure(measure));
    }
  }
  return BOM + lines.join("\n") + "\n";
}

module.exports = { DIFFICULTIES, convert, formatSong, singleLine };

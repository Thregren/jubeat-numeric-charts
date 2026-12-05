/* Timing helpers for Jubeat MEMO, from the MIT-licensed jubeat-chart-viewer. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JubeatCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Generous resource bound (six hours), independent of the judgement algorithm.
  const MAX_CHART_SECONDS = 21600;
  function boundedTime(value) {
    if (!Number.isFinite(value) || Math.abs(value) > MAX_CHART_SECONDS)
      throw new Error("谱面时间超出允许范围（最长六小时）");
    return value;
  }

  function beatToFloat(beat) {
    if (Array.isArray(beat)) {
      const [a, b, c] = beat;
      const den = c || 1;
      return a + (b || 0) / den;
    }
    return Number(beat) || 0;
  }

  function buildTimeMap(events) {
    // events: [{beat, bpm}]；返回 {beatToSec, secToBeat, bpmAt, segments}
    const evs = events
      .map((e) => ({ beat: beatToFloat(e.beat), bpm: Number(e.bpm) || 120 }))
      .sort((a, b) => a.beat - b.beat);
    if (!evs.length) evs.push({ beat: 0, bpm: 120 });
    if (evs[0].beat > 0) evs.unshift({ beat: 0, bpm: evs[0].bpm });

    const segs = [];
    let t = 0;
    for (let i = 0; i < evs.length; i++) {
      const cur = evs[i];
      if (i > 0) {
        const prev = evs[i - 1];
        t += ((cur.beat - prev.beat) * 60) / prev.bpm;
      }
      boundedTime(t);
      const endBeat = i + 1 < evs.length ? evs[i + 1].beat : Infinity;
      segs.push({ startBeat: cur.beat, endBeat, startSec: t, bpm: cur.bpm });
    }

    function beatToSec(bf) {
      if (bf <= segs[0].startBeat) {
        const s = segs[0];
        return boundedTime(s.startSec + ((bf - s.startBeat) * 60) / s.bpm);
      }
      let lo = 0;
      let hi = segs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (segs[mid].startBeat <= bf) lo = mid;
        else hi = mid - 1;
      }
      const s = segs[lo];
      return boundedTime(s.startSec + ((bf - s.startBeat) * 60) / s.bpm);
    }

    function secToBeat(sec) {
      let lo = 0;
      let hi = segs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (segs[mid].startSec <= sec) lo = mid;
        else hi = mid - 1;
      }
      const s = segs[lo];
      return s.startBeat + ((sec - s.startSec) * s.bpm) / 60;
    }

    function bpmAt(sec) {
      let lo = 0;
      let hi = segs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (segs[mid].startSec <= sec) lo = mid;
        else hi = mid - 1;
      }
      return segs[lo].bpm;
    }

    return { beatToSec, secToBeat, bpmAt, segments: segs };
  }

  // Display precision is independent from the tempo map used for note timing.
  function formatBpm(events, fallback = 0) {
    const values = (Array.isArray(events) ? events : []).map(e => Number(e?.bpm))
      .filter(bpm => Number.isFinite(bpm) && bpm > 0);
    if (!values.length && Number.isFinite(Number(fallback)) && Number(fallback) > 0) values.push(Number(fallback));
    if (!values.length) return "—";
    let min = Infinity, max = 0;
    for (const bpm of values) { const display = Math.round(bpm); min = Math.min(min, display); max = Math.max(max, display); }
    return min === max ? String(min) : `${min}–${max}`;
  }

  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  function validateChart(data) {
    if (!object(data) || !object(data.meta) || !Array.isArray(data.note) || !Array.isArray(data.time)
      || data.note.length > 200000 || data.time.length > 20000) throw new Error("谱面格式无效");
    const validBeat = (beat) => Array.isArray(beat) && beat.length === 3
      && beat.every(Number.isFinite) && beat[2] > 0 && Number.isFinite(beat[0] + beat[1] / beat[2]);
    for (const events of [data.time, data.note]) {
      for (const event of events) {
        if (!object(event) || !validBeat(event.beat)
          || (event.endbeat != null && !validBeat(event.endbeat))
          || (event.bpm != null && (!Number.isFinite(event.bpm) || event.bpm <= 0))
          || (event.offset != null && (!Number.isFinite(event.offset) || Math.abs(event.offset) > 21600 * 1000))
          || (event.index != null && (!Number.isInteger(event.index) || event.index < 0 || event.index > 15)))
          throw new Error("谱面拍点、速度或按键无效");
      }
    }
    return data;
  }

  // The MEMO matcher only needs the viewer's pad and head/tail times.
  function parseNotes(chart) {
    const timeEvents = chart.time || [];
    const map = buildTimeMap(timeEvents);
    const notes = [];
    for (const raw of chart.note || []) {
      if (raw.type === 1 || raw.index == null) continue;
      const t = map.beatToSec(beatToFloat(raw.beat));
      const endT = raw.endbeat == null ? null : map.beatToSec(beatToFloat(raw.endbeat));
      if (endT != null && endT < t) throw new Error("长押结束早于开始");
      notes.push({ index: raw.index, t, endT });
    }
    notes.sort((a, b) => a.t - b.t);
    return { notes, timeEvents, baseBpm: timeEvents.find(event => event.bpm > 0)?.bpm || 0 };
  }

  return { MAX_CHART_SECONDS, beatToFloat, buildTimeMap, formatBpm, validateChart, parseNotes };
});

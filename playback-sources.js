/* Playback provenance is independent of the popularity snapshot. */
(function (root) {
  "use strict";
  function seconds(value) {
    if (/^\d+$/.test(value)) return Number(value);
    const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value || "");
    return match && match[0] ? Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0) : 0;
  }
  function parse(rawUrl) {
    try {
      const u = new URL(rawUrl);
      const host = u.hostname.replace(/^www\./, "");
      if (u.protocol !== "https:") return null;
      const start = seconds(u.searchParams.get("t") || u.searchParams.get("start") || "");
      if (["youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
        const id = host === "youtu.be" ? u.pathname.slice(1).split("/")[0] : u.searchParams.get("v");
        if (!/^[\w-]{11}$/.test(id || "")) return null;
        return { id: "youtube", key: "youtube:" + id, label: "YouTube", start,
          watchUrl: "https://www.youtube.com/watch?v=" + id + (start ? "&t=" + start : ""),
          embedUrl: "https://www.youtube-nocookie.com/embed/" + id + "?rel=0" + (start ? "&start=" + start : "") };
      }
      if (["bilibili.com", "m.bilibili.com"].includes(host)) {
        const id = /^\/video\/(BV[0-9A-Za-z]+)(?:\/|$)/.exec(u.pathname)?.[1];
        if (!id) return null;
        const part = Math.max(1, parseInt(u.searchParams.get("p"), 10) || 1);
        return { id: "bilibili", key: "bilibili:" + id + ":" + part, label: "B站", start,
          watchUrl: "https://www.bilibili.com/video/" + id + "/" + (part > 1 ? "?p=" + part : ""),
          embedUrl: "https://player.bilibili.com/player.html?isOutside=true&bvid=" + id + "&p=" + part + "&high_quality=1&danmaku=0&autoplay=0" };
      }
    } catch {}
    return null;
  }
  function resolve(presentation, credits = []) {
    const primary = parse(presentation.videoSource);
    const sources = [];
    if (primary) {
      // Same-video credits can carry the audited performance start time.
      const timed = credits.map(item => parse(item[1])).find(item => item?.key === primary.key && item.start > 0);
      sources.push({ ...(timed || primary), account: presentation.videoAccount,
        shortAccount: presentation.videoAccountShort || presentation.videoAccount });
    }
    // Only explicitly reviewed alternatives can become another playback source.
    for (const approved of presentation.alternateVideoSources || []) {
      const source = parse(approved.url);
      if (source && approved.account && !sources.some(item => item.key === source.key)) {
        sources.push({ ...source, account: approved.account, shortAccount: approved.shortAccount || approved.account });
      }
    }
    return sources;
  }
  const api = { parse, resolve };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PlaybackSources = api;
})(globalThis);

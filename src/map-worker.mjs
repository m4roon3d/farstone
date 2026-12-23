/* Runs the map engine's worker with one addition. Kannada letters joined by a virama (as in ಕೃಷ್ಣ) are one shape, but browsers count them as two;
   keeping them together lets the map draw them joined. */
import 'https://cdn.jsdelivr.net/npm/maplibre-gl@__ML__/dist/maplibre-gl-worker.mjs';
const P=Intl.Segmenter?.prototype, old=P?.segment;
if (old) P.segment=function(t) { const s=old.call(this,t); if (!/\u0CCD[\u0C95-\u0CB9\u0CDE]/.test(t)||this.resolvedOptions().granularity!=='grapheme') return s; const o=[]; for (const x of s) { const l=o[o.length-1]; if (l&&/\u0CCD\u200D?$/.test(l.segment)&&/^[\u0C95-\u0CB9\u0CDE]/.test(x.segment)) l.segment+=x.segment; else o.push({ segment:x.segment, index:x.index, input:t }); } return o; };

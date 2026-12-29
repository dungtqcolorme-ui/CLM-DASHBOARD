import assert from "node:assert/strict";
import test from "node:test";
import { routeLoader } from "./helpers/load-route.mjs";
const load = routeLoader({});
const { blankTimeline, roughCut } = load("app/marketing/video/timeline-model.ts");
const { parseVideoCommand } = load("lib/marketing/video-domain.ts");
import { randomUUID } from "node:crypto";
const make = patch => ({ id: randomUUID(), status: "ready", kind: "video", rights: "approved",
  allowed_channels: ["facebook"], duration: 9, valid_until: null, ...patch });
test("rough cut includes only eligible sources, is muted, and passes server validation", () => {
  const a = make({duration: 1.273}), b = make({});
  const result = roughCut(blankTimeline, [a, make({rights:"revoked"}), make({kind:"audio"}),
    make({valid_until:"invalid"}), make({valid_until:"2020-01-01"}), make({allowed_channels:[]}),
    make({status:"pending_upload"}), b], Date.now(), randomUUID);
  assert.deepEqual(result.clips.map(c=>[c.source_id,c.start,c.out_point,c.muted]),[[a.id,0,1.27,true],[b.id,1.27,3,true]]);
  assert.equal(blankTimeline.clips.length,0);
  assert.throws(()=>roughCut(result,[a],Date.now(),randomUUID), /trống/);
  assert.throws(()=>roughCut(blankTimeline,[make({rights:"needs_review"})],Date.now(),randomUUID), /Chưa có/);
  assert.doesNotThrow(()=>parseVideoCommand({action:"create_video_project",content_id:randomUUID(),title:"Video",timeline:result}));
});
test("rough cut respects 180 second ceiling",()=>{
  const result=roughCut(blankTimeline,Array.from({length:68},()=>make({})),Date.now(),randomUUID);
  assert.equal(result.clips.length,60);
  assert.equal(result.duration,180);
});

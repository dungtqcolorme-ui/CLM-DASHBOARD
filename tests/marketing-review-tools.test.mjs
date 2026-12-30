import test from "node:test";
import assert from "node:assert/strict";
import {routeLoader} from "./helpers/load-route.mjs";
const load=routeLoader({"./timeline-model":routeLoader({})("app/marketing/video/timeline-model.ts")});
const {importSrt,exportSrt}=load("app/marketing/video/subtitles.ts");
const {checkReview,reviewLimit}=load("app/marketing/video/review-recording.ts");
const clip={source_id:"a",start:2,in_point:5,out_point:8,track:0,transition:"cut"};
const srt="\uFEFF1\r\n00:00:03,000 --> 00:00:05,120\r\nChào\r\nbạn\r\n\r\n2\r\n00:00:07,280 --> 00:00:10,000\r\nTạm biệt";
test("SRT trims to the selected source interval, shifts to timeline and requires verification",()=>{
  const cues=importSrt(srt,clip,[]);
  assert.deepEqual(cues.map(c=>[c.start,c.end,c.manually_verified]),[[2,2.12,false],[4.28,5,false]]);
  assert.throws(()=>exportSrt(cues));
  const output=exportSrt(cues.reverse().map(c=>({...c,manually_verified:true})));
  assert.match(output,/00:00:02,000 --> 00:00:02,120\r\nChào\r\nbạn/);
  assert.match(output,/00:00:04,280 --> 00:00:05,000/);
  assert.throws(()=>importSrt(srt,clip,cues),/chồng/);
  assert.throws(()=>importSrt(srt,{...clip,locked:true},[]),/khóa/);
  assert.throws(()=>importSrt(srt.replace("03,000","63,000"),clip,[]),/thời gian/);
});
test("review download rejects changed sources, stale timelines and excessive simultaneous decoders",()=>{
  const source={id:"a",kind:"video",version:1,reported_sha256:"sha",team_id:"t",status:"ready",rights:"approved",allowed_channels:["facebook"],duration:9};
  const project={id:"p",team_id:"t",version:1,timeline:{clips:[clip],audio:[],captions:[],overlays:[]}};
  const live={projects:[project],sources:[source]};
  assert.deepEqual(checkReview(project,[source],live),[source]);
  for(const patch of [{rights:"revoked"},{version:2},{reported_sha256:"other"},{valid_until:"2000-01-01"}]){
    assert.throws(()=>checkReview(project,[source],{...live,sources:[{...source,...patch}]}));
  }
  assert.throws(()=>checkReview({...project,version:2},[source],live));
  assert.equal(reviewLimit(project),"");
  const layers = Array.from({length:5},(_,track)=>({...clip,track,transition:"slide"}));
  assert.equal(reviewLimit({timeline:{...project.timeline,clips:layers,audio:layers,overlays:[{}]}}),"");
  assert.ok(reviewLimit({timeline:{...project.timeline,clips:[...layers,clip]}}));
  assert.equal(reviewLimit({timeline:{...project.timeline,clips:[...layers,{...clip,start:5}]}}),"");
});

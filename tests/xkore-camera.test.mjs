import test from 'node:test';
import assert from 'node:assert/strict';
import { xkoreCamera, xkoreCanvasSize, panXKoreCamera, zoomXKoreCamera, fitXKoreCamera,
  XKORE_MIN_SCALE, XKORE_MAX_SCALE } from '../src/lib/xkore/camera.mjs';

const sparse = {width:1000,height:620};
const dense = {width:1644,height:1020};
const mobile = {width:390,height:600};
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+' != '+b);

test('default 1:1 scale maintains label size and screen core positions as world expands',()=>{
  const before = xkoreCamera(sparse,mobile);
  const after = xkoreCamera(dense,mobile,{zoom:before.scale,center:before.center});
  assert.equal(before.scale,1);
  assert.equal(after.scale,1);
  assert.deepEqual(after.viewBox,before.viewBox);
  assert.deepEqual(xkoreCanvasSize(dense),{...dense,scale:1});
  assert.deepEqual(xkoreCanvasSize(sparse,2),{width:2000,height:1240,scale:2});
});

test('pan is pixel-relative and clamps to the world edge; excessive finite inputs remain bounded',()=>{
  const start = xkoreCamera(dense,mobile,{zoom:2});
  const next = panXKoreCamera(dense,mobile,start,{dx:120,dy:80});
  near(next.center.x,start.center.x+60);
  near(next.center.y,start.center.y+40);
  const last = panXKoreCamera(dense,mobile,next,{dx:1e308,dy:1e308});
  near(last.viewBox.x+last.viewBox.width,dense.width);
  near(last.viewBox.y+last.viewBox.height,dense.height);
  const first = panXKoreCamera(dense,mobile,last,{dx:-1e308,dy:-1e308});
  near(first.viewBox.x,0);
  near(first.viewBox.y,0);
});

test('zoom around a viewport coordinate preserves the world focal point unless clamped',()=>{
  const a=xkoreCamera(dense,mobile,{center:{x:800,y:500},zoom:1});
  const p={x:120,y:210};
  const before={x:a.viewBox.x+p.x/a.scale,y:a.viewBox.y+p.y/a.scale};
  const b=zoomXKoreCamera(dense,mobile,a,2,p);
  const after={x:b.viewBox.x+p.x/b.scale,y:b.viewBox.y+p.y/b.scale};
  assert.deepEqual(after,before);
  assert.equal(b.scale,2);
  assert.equal(zoomXKoreCamera(dense,mobile,b,1e308).scale,XKORE_MAX_SCALE);
});

test('fit includes all geometry and centers letterboxing, with no unauthorized scale changes',()=>{
  const fitted=fitXKoreCamera(dense,mobile);
  near(fitted.scale,mobile.width/dense.width);
  assert.ok(fitted.viewBox.x<=0 && fitted.viewBox.y<=0);
  assert.ok(fitted.viewBox.x+fitted.viewBox.width>=dense.width-1e-6);
  assert.ok(fitted.viewBox.y+fitted.viewBox.height>=dense.height-1e-6);
  assert.equal(fitXKoreCamera({width:16384,height:16384},{width:1,height:1}).scale,XKORE_MIN_SCALE);
  const large=xkoreCamera(sparse,{width:1300,height:1000});
  assert.deepEqual(large.center,{x:500,y:310});
  assert.deepEqual(panXKoreCamera(sparse,{width:1300,height:1000},large,{dx:500,dy:-500}),large);
});

test('invalid dimensions, centers and scales are rejected',()=>{
  assert.throws(()=>xkoreCamera(dense,{width:0,height:1}),/dimensions/);
  assert.throws(()=>xkoreCanvasSize({width:Infinity,height:1}),/dimensions/);
  assert.throws(()=>xkoreCanvasSize(sparse,NaN),/zoom/);
  assert.throws(()=>xkoreCamera(sparse,mobile,{center:{x:NaN,y:100}}),/center/);
});

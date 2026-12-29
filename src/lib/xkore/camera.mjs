/**
 * Pure geometry for an XKore camera. Coordinates are world units, not
 * percentages of the current viewBox. At scale 1 a 12-unit label is 12 CSS
 * px, independent of satellites or screen size. Fit is an explicit opt-in;
 * panning or scrolling keeps a readable scale on small screens.
 */
export const XKORE_MIN_SCALE = 1 / 16384;
export const XKORE_MAX_SCALE = 4;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

function dimensions(value, name) {
  if (!value || !Number.isFinite(value.width) || !Number.isFinite(value.height) ||
      value.width < 1 || value.height < 1 || value.width > 16384 || value.height > 16384)
    throw new Error('Invalid XKore ' + name + ' dimensions.');
  return value;
}

function scaleFor(zoom) {
  if (!Number.isFinite(zoom) || zoom <= 0) throw new Error('Invalid XKore zoom.');
  return clamp(zoom, XKORE_MIN_SCALE, XKORE_MAX_SCALE);
}

function finitePoint(point, name) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
    throw new Error('Invalid XKore ' + name + '.');
  return point;
}

function centerAxis(c, size, visibleSize) {
  // Center a canvas that fits; otherwise prevent scrolling past its bounds.
  return visibleSize >= size ? size / 2 : clamp(c, visibleSize / 2, size - visibleSize / 2);
}

/** Constant physical scale; useful with an ordinary overflow:auto viewport. */
export function xkoreCanvasSize(layout, zoom = 1) {
  const {width,height} = dimensions(layout, 'layout');
  const scale = scaleFor(zoom);
  return {width:width * scale,height:height * scale,scale};
}

/**
 * A custom viewBox for a viewport of fixed CSS-pixel width/height.
 * Use the returned camera.center when changing layout dims, preserving the
 * same world focal point subject only to clamping at a newly smaller border.
 */
export function xkoreCamera(layout, viewport, {zoom = 1, center = null} = {}) {
  const bounds = dimensions(layout, 'layout');
  const frame = dimensions(viewport, 'viewport');
  const scale = scaleFor(zoom);
  const desired = center === null ? {x: Math.min(500,bounds.width/2), y: Math.min(310,bounds.height/2)}
    : finitePoint(center,'camera center');
  const width = frame.width / scale, height = frame.height / scale;
  const actual = {
    x:centerAxis(desired.x,bounds.width,width),
    y:centerAxis(desired.y,bounds.height,height),
  };
  return {scale,width,height,center:actual,
    viewBox:{x:actual.x-width/2,y:actual.y-height/2,width,height}};
}

/** Positive dx/dy move the camera center right/down, in viewport pixels. */
export function panXKoreCamera(layout, viewport, camera, {dx=0,dy=0} = {}) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error('Invalid XKore pan.');
  const current = xkoreCamera(layout,viewport,{zoom:camera.scale,center:camera.center});
  return xkoreCamera(layout,viewport,{zoom:current.scale,
    center:{x:current.center.x+clamp(dx/current.scale,-layout.width,layout.width),
      y:current.center.y+clamp(dy/current.scale,-layout.height,layout.height)}});
}

/**
 * Zoom about a viewport pixel (or its center). At edges the target center
 * is clamped, which is the only case where focal preservation can fail.
 */
export function zoomXKoreCamera(layout, viewport, camera, zoom, focal = null) {
  const frame=dimensions(viewport,'viewport');
  const current=xkoreCamera(layout,frame,{zoom:camera.scale,center:camera.center});
  const p=focal===null?{x:frame.width/2,y:frame.height/2}:finitePoint(focal,'zoom focal point');
  const x=clamp(p.x,0,frame.width), y=clamp(p.y,0,frame.height);
  const next=scaleFor(zoom);
  const world={x:current.viewBox.x+x/current.scale,y:current.viewBox.y+y/current.scale};
  return xkoreCamera(layout,frame,{zoom:next,
    center:{x:world.x+(frame.width/2-x)/next,y:world.y+(frame.height/2-y)/next}});
}

/** Fit all geometry at once; never magnify a layout that already fits. */
export function fitXKoreCamera(layout, viewport) {
  const bounds=dimensions(layout,'layout'), frame=dimensions(viewport,'viewport');
  return xkoreCamera(bounds,frame,{
    zoom:Math.min(1,frame.width/bounds.width,frame.height/bounds.height),
    center:{x:bounds.width/2,y:bounds.height/2},
  });
}

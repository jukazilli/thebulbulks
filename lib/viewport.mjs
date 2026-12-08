// VisualViewport can shrink or pan when a keyboard overlays the layout viewport.
// Do not interpret pinch zoom as a keyboard, and do not hard-code phone dimensions.
export function keyboardInsets({layoutHeight,height,offsetTop=0,scale=1,editing=false}){
 if(!editing||Math.abs(scale-1)>.02||![layoutHeight,height,offsetTop].every(Number.isFinite)||height<=0||layoutHeight-height<120)return {top:0,bottom:0,open:false};
 const top=Math.max(0,Math.round(offsetTop)),bottom=Math.max(0,Math.round(layoutHeight-height-top));
 return {top,bottom,open:true};
}

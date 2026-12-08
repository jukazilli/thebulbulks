// Calculator-style duration entry: digits fill from seconds toward hours.
export function maskTime(value,pairs=3){
 const text=String(value);if(!text.trim())return '';
 if(!/^[0-9:]+$/.test(text))return null;
 const digits=text.replace(/:/g,'');if(!digits)return '';
 const significant=digits.replace(/^0+/,'');
 if(significant.length>pairs*2)return null;
 return significant.padStart(pairs*2,'0').match(/../g).join(':');
}
// A deletion of a separator alone should also delete the adjacent digit.
export function editTimeMask(previous,next,pairs=3){
 if(next.length<previous.length&&next.replace(/:/g,'')===previous.replace(/:/g,'')){
 let i=0;while(i<next.length&&previous[i]===next[i])i++;
 const at=previous.slice(0,i).replace(/:/g,'').length;
 const digits=next.replace(/:/g,'');
 return maskTime(digits.slice(0,Math.max(0,at-1))+digits.slice(at),pairs);
 }
 return maskTime(next,pairs);
}

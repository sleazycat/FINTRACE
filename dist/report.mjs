export const sections = [
  'Investigation summary', 'Fraud evidence', 'Alternative explanations',
  'Missing evidence', 'Recommended analyst response'
];
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Asia/Kolkata', hour:'2-digit', minute:'2-digit', second:'2-digit'
});
const calendar = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Asia/Kolkata', year:'numeric', month:'short', day:'2-digit'
});
export const time = value => clock.format(new Date(value))+' IST';
export const stamp = value => calendar.format(new Date(value))+' · '+time(value);
export const esc = value => String(value??'').replace(/[&<>"']/g,
  c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Escape first. Only fixed formatting tags can enter the resulting HTML.
function inline(text){
  return esc(text).replace(/\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`/g,
    (_,a,b,code)=>code ? '<code>'+code+'</code>' : '<strong>'+(a||b)+'</strong>');
}
export function markdown(text){
  const blocks=[];
  let list='', paragraph=[];
  function flush(){
    if(list) blocks.push('</'+list+'>');
    if(paragraph.length) blocks.push('<p>'+inline(paragraph.join(' '))+'</p>');
    list=''; paragraph=[];
  }
  for(const line of text.split('\n').map(x=>x.trim())){
    const heading=line.match(/^#{1,6}\s+(.+)/);
    const item=line.match(/^([-*+]|\d+[.)])\s+(.+)/);
    if(!line || heading){
      flush();
      if(heading) blocks.push('<h4>'+inline(heading[1])+'</h4>');
    }else if(item){
      const type=/^\d/.test(item[1])?'ol':'ul';
      if(type!==list){flush(); list=type; blocks.push('<'+type+'>')}
      blocks.push('<li>'+inline(item[2])+'</li>');
    }else{
      if(list) flush();
      paragraph.push(line);
    }
  }
  flush();
  return blocks.join('');
}

export function reportSections(text,expanded){
  const groups=sections.map(()=>[]);
  let current=0;
  for(const line of text.split(/\r?\n/)){
    const label=line.trim().replace(/^#+\s*/, '').replace(/^\d+[.)]\s*/, '')
      .replace(/\*\*|__/g,'').replace(/:$/, '').trim().toLowerCase();
    const index=sections.findIndex(name=>name.toLowerCase()===label);
    if(index>=0) current=index;
    else groups[current].push(line);
  }
  return sections.map((name,i)=>
    '<details data-section="'+i+'" '+(expanded.has(i)?'open':'')+'><summary>'+name+
    '</summary><div class="report">'+(markdown(groups[i].join('\n'))||
      '<p class="tagline">No separate section returned.</p>')+'</div></details>').join('');
}

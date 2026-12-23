// Both pages use the same definition of an attempt. Only the owner of the list edits it.
window.installShardPlan = function (onGoal, onAttempts) {
  'use strict';
  const $ = id => document.getElementById('shard-'+id);
  const panel=$('plan'), select=$('goal'), odds=window.ShardOdds;
  const count = n => n.toLocaleString('en-US');
  const duration = n => {
    const seconds=n*10;
    return [Math.floor(seconds/3600)+'h',Math.floor(seconds/60)%60+'m',seconds%60+'s']
      .filter(s=>!s.startsWith('0')).join(' ');
  };
  const percentage = (p,possible) => {
    if (!possible) return '0%';
    if (p<0.0001) return '<0.01%';
    if (p>0.9999) return '>99.99%';
    const rounded=(p*100).toFixed(2);
    // At the high targets the nearest hundredth can round an insufficient batch up.
    for (const threshold of [50,90,95,99]) {
      if (Number(rounded)===threshold && p<threshold/100) return '<'+threshold+'%';
    }
    return rounded+'%';
  };
  for (let i=1;i<=64;i++) select.add(new Option(i,i));
  select.addEventListener('change',()=>onGoal(Number(select.value)));
  const choices=[50,90,95,99].map(percent=>{
    const button=document.createElement('button');
    button.type='button';
    button.id='shard-'+percent;
    const label=document.createElement('b'), size=document.createElement('span');
    label.textContent=percent+'%';
    button.append(label,size);
    button.addEventListener('click',()=>onAttempts(Number(button.value)));
    $('choices').append(button);
    return {button,size,percent};
  });
  let shown=0;
  return function update(attempts,goal) {
    panel.hidden=!attempts;
    if (!attempts) return '';
    const p=odds.chance(attempts,goal);
    const rate=percentage(p,attempts>=goal);
    const target='at least '+goal+(goal===1?' impurity':' impurities');
    const caption='chance of '+target+' from '+count(attempts)+(attempts===1?' shard':' shards');
    const time=duration(attempts);
    $('rate').textContent=rate;
    $('caption').textContent=caption;
    $('fill').style.width=(p*100)+'%';
    $('time').textContent='Smelting time for this batch · '+time;
    select.value=String(goal);
    for (const {button,size,percent} of choices) {
      if (shown!==goal) {
        const n=odds.required(goal,percent);
        button.value=String(n);
        size.textContent=count(n);
        button.setAttribute('aria-label','Use '+count(n)+' shards for a '+percent+'% chance of '+target);
      }
      button.classList.toggle('shard-selected',Number(button.value)===attempts);
    }
    shown=goal;
    return rate+' '+caption+'. Allow '+time+' in one continuously fueled furnace at normal speed (20 TPS) with output space.';
  };
};

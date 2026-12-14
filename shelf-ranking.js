const ShelfHeat = {
  value(record, now=Date.now()) {
    return record && ['verified','cached'].includes(record.status) && Number.isSafeInteger(record.plays) && record.plays>=0 && now-Date.parse(record.checked)<=7*86400000 ? record.plays : null;
  },
  compare(a,b,snapshot,now=Date.now()) {
    const av=this.value(snapshot.records[a[0]],now),bv=this.value(snapshot.records[b[0]],now);
    if(av===null||bv===null){if(av!==bv)return av===null?1:-1;}
    else if(av!==bv)return bv-av;
    return b[0].localeCompare(a[0]);
  },
  layout(ranked) {const left=ranked.filter((_,i)=>i%2===1).reverse();return {records:[...left,...ranked.filter((_,i)=>i%2===0)],center:left.length};}
};

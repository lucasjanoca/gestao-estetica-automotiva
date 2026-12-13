/* InfoTech.io — relatório visual baseado nos lançamentos reais do período. */
(() => {
 'use strict';
 const style=document.createElement('style');
 style.textContent=`
 .it-report-chart{margin:0 0 20px;padding:22px;border:1px solid #315575;border-radius:16px;background:linear-gradient(145deg,#142942,#0d1c2e);box-shadow:0 8px 24px #0002;min-width:0}
 .it-report-chart h3{margin:0;font-size:18px;color:#f3f8ff}.it-chart-intro{color:#b9cce1;font-size:12px;margin:6px 0 0}
 .it-chart-header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap}
 .it-chart-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:#d7e6f6}.it-chart-legend span{display:flex;align-items:center;gap:6px}.it-chart-dot{width:10px;height:10px;border-radius:3px;background:#58adff}.it-chart-dot.expense{background:#f9a96c}
 .it-chart-scroll{overflow-x:auto;max-width:100%;padding-top:12px}.it-chart-svg{display:block;width:100%;min-width:330px;height:auto;max-height:320px}
 .it-chart-empty{padding:30px 12px;text-align:center;color:#b9cce1;font-size:13px;border:1px dashed #35516e;border-radius:10px;margin-top:18px}
 .it-report-chart details{margin-top:10px;color:#b9cce1;font-size:12px}.it-report-chart summary{cursor:pointer;font-weight:600;padding:5px 0}.it-chart-values{width:100%;border-collapse:collapse;margin-top:7px}.it-chart-values td,.it-chart-values th{padding:8px 6px;text-align:right;border-bottom:1px solid #29435e;color:#d8e8f7;font-size:12px}.it-chart-values th:first-child,.it-chart-values td:first-child{text-align:left}
 @media(max-width:600px){.it-report-chart{padding:14px}.it-chart-header{gap:8px}.it-chart-legend{gap:9px}.it-chart-svg{min-width:300px}.it-chart-values td,.it-chart-values th{font-size:11px;padding:7px 4px}}
 `;document.head.append(style);
 function dailySeries(from,to,transactions){
  const rows=[];const day=new Date(from+'T12:00:00');
  for(let i=0;i<7;i++){
   const date=iso(day);if(date>to)break;
   let income=0,expense=0;
   for(const tx of transactions||[]){if(tx.date!==date)continue;const value=Number(tx.amount);if(!Number.isFinite(value)||value<0)continue;if(tx.type==='entrada')income+=value;else if(tx.type==='saida')expense+=value;}
   rows.push({date,income,expense});day.setDate(day.getDate()+1);
  }
  return rows;
 }
 function chartMarkup(rows){
  const legend='<div class="it-chart-legend"><span><i class="it-chart-dot"></i> Recebimentos</span><span><i class="it-chart-dot expense"></i> Despesas</span></div>';
  const header='<div class="it-chart-header"><div><h3>Movimentação financeira</h3><p class="it-chart-intro">Recebimentos e despesas por dia, no período selecionado.</p></div>'+legend+'</div>';
  const maximum=Math.max(0,...rows.flatMap(r=>[r.income,r.expense]));
  if(!maximum)return '<section class="it-report-chart" aria-label="Gráfico financeiro">'+header+'<div class="it-chart-empty">Nenhuma movimentação financeira registrada neste período.</div></section>';
  const magnitude=Math.pow(10,Math.floor(Math.log10(maximum)));
  const ceiling=Math.ceil(maximum/magnitude)*magnitude;
  const left=108,right=730,top=18,bottom=210,plotHeight=bottom-top,group=(right-left)/rows.length;
  const barWidth=Math.min(46,group*.27),gap=Math.min(9,group*.06);
  const y=value=>bottom-value/ceiling*plotHeight;
  const formatTick=value=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(value);
  let grid='';for(let i=0;i<=4;i++){const val=ceiling*i/4,yy=y(val);grid+='<line x1="'+left+'" y1="'+yy+'" x2="'+right+'" y2="'+yy+'" stroke="#2c4662" stroke-width="1"/><text x="'+(left-9)+'" y="'+(yy+4)+'" text-anchor="end" fill="#b9cce1" font-size="11">R$ '+e(formatTick(val))+'</text>';}
  let bars='';for(let i=0;i<rows.length;i++){const r=rows[i],center=left+group*(i+.5);for(const [value,color,x,label] of [[r.income,'#58adff',center-barWidth-gap/2,'Recebimentos'],[r.expense,'#f9a96c',center+gap/2,'Despesas']]){const height=bottom-y(value);if(height>0)bars+='<rect x="'+x+'" y="'+y(value)+'" width="'+barWidth+'" height="'+height+'" rx="'+Math.min(4,height/2)+'" fill="'+color+'"><title>'+e(human(r.date)+' — '+label+': '+money(value))+'</title></rect>';}
   bars+='<text x="'+center+'" y="232" text-anchor="middle" fill="#d7e6f6" font-size="12">'+e(human(r.date,{day:'2-digit',month:'2-digit'}))+'</text>';
  }
  const table='<details><summary>Ver valores por dia</summary><table class="it-chart-values"><thead><tr><th>Data</th><th>Recebimentos</th><th>Despesas</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+e(human(r.date,{day:'2-digit',month:'2-digit'}))+'</td><td>'+e(money(r.income))+'</td><td>'+e(money(r.expense))+'</td></tr>').join('')+'</tbody></table></details>';
  return '<section class="it-report-chart" aria-label="Gráfico financeiro">'+header+'<div class="it-chart-scroll"><svg class="it-chart-svg" viewBox="0 0 750 248" role="img" aria-label="Gráfico de barras de recebimentos e despesas por dia">'+grid+bars+'</svg></div>'+table+'</section>';
 }
 const oldReports=reportsView;
 reportsView=function(...args){
  const result=oldReports(...args);
  if(!CLOUD.active||CLOUD.roleByWorkspace?.[CLOUD.workspace?.id]!=='owner')return result;
  const range=dateSpan(period);
  const chart=chartMarkup(dailySeries(range.from,range.to,db.transactions));
  const anchor='<div class="finance-grid">';
  return result.includes(anchor)?result.replace(anchor,()=>chart+anchor):result+chart;
 };
})();
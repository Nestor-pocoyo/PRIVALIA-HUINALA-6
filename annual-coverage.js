(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const street=byId('streetSelect'),house=byId('houseSelect'),year=byId('annualCoverageYear');
  const panel=byId('annualCoverage'),months=byId('annualCoverageMonths'),status=byId('annualCoverageStatus');
  if(!street||!house||!year||!panel||!months||!status)return;
  const names=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const current=Math.max(2026,new Date().getFullYear());
  for(let y=current+1;y>=2026;y--){const option=document.createElement('option');option.value=String(y);option.textContent=String(y);year.appendChild(option)}
  year.value=String(current);
  let requestNumber=0;
  async function refresh(){
    const id=++requestNumber,st=String(street.value||'').toUpperCase(),num=String(house.value||'');
    if(!/^(CALIPSO|CLIO|OLIMPIA|ORION|PARIS)$/.test(st)||!/^\d{1,4}$/.test(num)){panel.hidden=true;months.replaceChildren();status.textContent='';return}
    panel.hidden=false;months.replaceChildren();status.textContent='Consultando cobertura…';
    const config=window.PORTAL_CONFIG;
    if(!config?.supabaseUrl||!config?.anonKey){status.textContent='No fue posible consultar la cobertura.';return}
    try{
      const response=await fetch(`${String(config.supabaseUrl).replace(/\/$/,'')}/rest/v1/rpc/meses_anualidad_publicos`,{
        method:'POST',headers:{apikey:config.anonKey,'Content-Type':'application/json'},
        body:JSON.stringify({p_home:`${st}-${Number(num)}`,p_year:Number(year.value)})
      });
      if(!response.ok)throw new Error('No disponible');
      const data=await response.json();if(id!==requestNumber)return;
      if(!data?.available||!Array.isArray(data.months)){status.textContent='Aún no hay información publicada de esta vivienda para el año seleccionado.';return}
      const covered=new Set(data.months.filter(n=>Number.isInteger(n)&&n>=1&&n<=12));
      names.forEach((name,index)=>{const el=document.createElement('span'),paid=covered.has(index+1);el.className=`annual-coverage-month${paid?' covered':''}`;el.textContent=paid?`${name} ★`:name;el.setAttribute('aria-label',`${name}: ${paid?'cubierto por anualidad':'sin cobertura anual publicada'}`);months.appendChild(el)});
      status.textContent=covered.size?`${covered.size} mes(es) con anualidad registrada en ${year.value}.`:'No hay meses con anualidad registrados para este año. Esto no indica si hay adeudo.';
    }catch(error){if(id===requestNumber)status.textContent='No fue posible consultar la cobertura. Inténtalo de nuevo más tarde.'}
  }
  street.addEventListener('change',refresh);house.addEventListener('change',refresh);year.addEventListener('change',refresh);
  ['clearBtn','completionNewBtn'].forEach(id=>byId(id)?.addEventListener('click',refresh));
})();


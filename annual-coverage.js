(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const street=byId('streetSelect'),house=byId('houseSelect'),year=byId('annualCoverageYear');
  const panel=byId('annualCoverage'),months=byId('annualCoverageMonths'),status=byId('annualCoverageStatus');
  if(!street||!house||!year||!panel||!months||!status)return;
  const names=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const current=Math.max(2026,new Date().getFullYear());
  for(let y=current+1;y>=2023;y--){const option=document.createElement('option');option.value=String(y);option.textContent=String(y);year.appendChild(option)}
  year.value=String(current);
  let requestNumber=0;
  async function refresh(){
    const id=++requestNumber,st=String(street.value||'').toUpperCase(),num=String(house.value||'');
    if(!/^(CALIPSO|CLIO|OLIMPIA|ORION|PARIS)$/.test(st)||!/^\d{1,4}$/.test(num)){panel.hidden=true;months.replaceChildren();status.textContent='';return}
    panel.hidden=false;months.replaceChildren();status.textContent='Consultando estado mensual…';
    const config=window.PORTAL_CONFIG;
    if(!config?.supabaseUrl||!config?.anonKey){status.textContent='No fue posible consultar la cobertura.';return}
    try{
      const response=await fetch(`${String(config.supabaseUrl).replace(/\/$/,'')}/rest/v1/rpc/estado_mensual_publico`,{
        method:'POST',headers:{apikey:config.anonKey,'Content-Type':'application/json'},
        body:JSON.stringify({p_home:`${st}-${Number(num)}`,p_year:Number(year.value)})
      });
      if(!response.ok)throw new Error('No disponible');
      const data=await response.json();if(id!==requestNumber)return;
      if(!data?.available||!Array.isArray(data.months)||data.months.length!==12){status.textContent='Aún no hay información publicada de esta vivienda para el año seleccionado.';return}
      const kinds={'Pagado':['paid','✓','pagado'],'Anualidad':['annual','★','cubierto por anualidad'],'Pendiente':['pending','!','pendiente'],'En revisión':['review','!','en revisión'],'En conflicto':['review','!','en revisión'],'Sin dato':['unknown','—','sin información suficiente']};
      names.forEach((name,index)=>{const el=document.createElement('span'),[kind,mark,label]=kinds[data.months[index]]||kinds['Sin dato'];el.className=`annual-coverage-month ${kind}`;el.textContent=`${name} ${mark}`;el.setAttribute('aria-label',`${name}: ${label}`);months.appendChild(el)});
      status.textContent=`Estado publicado para ${year.value}. Los meses en gris requieren consultar la información disponible.`;
    }catch(error){if(id===requestNumber)status.textContent='No fue posible consultar la cobertura. Inténtalo de nuevo más tarde.'}
  }
  street.addEventListener('change',refresh);house.addEventListener('change',refresh);year.addEventListener('change',refresh);
  ['clearBtn','completionNewBtn'].forEach(id=>byId(id)?.addEventListener('click',refresh));
})();


export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}
const make=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});

export function ask({title,description,label,value='',submit,danger=false}){
  return new Promise(resolve=>{
    const dialog=make('dialog');dialog.className='action-sheet';
    const form=make('form');form.method='dialog';
    const heading=make('h2',title);heading.id='action-title';dialog.setAttribute('aria-labelledby',heading.id);
    form.append(heading,make('p',description));
    const input=make('input');
    if(label){
      const field=make('label',label);input.type='text';
      input.autocomplete='off';input.value=value;input.required=true;
      field.append(input);form.append(field);
    }
    const actions=make('div');actions.className='actions';
    const cancel=make('button','Cancel');cancel.type='button';cancel.onclick=()=>dialog.close();
    const confirm=make('button',submit);confirm.className=danger?'destructive':'primary';confirm.value='ok';
    actions.append(cancel,confirm);form.append(actions);dialog.append(form);document.body.append(dialog);
    dialog.onclose=()=>{const result=dialog.returnValue==='ok'?{value:input.value}:null;dialog.remove();resolve(result);};
    dialog.showModal();if(label){input.focus();input.select();}else cancel.focus();
  });
}


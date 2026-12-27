export const letterPrintStyle = `
@page { size: letter portrait; margin: .55in; }
* { box-sizing: border-box; }
body { margin: 0; font: 11pt Arial, sans-serif; color: #191919; background: white; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`;

// Clone only the rendered document, never the surrounding shop UI.
export function printCustomerDocument(source, title, css=letterPrintStyle) {
  if (!source) return false;
  const win=window.open("", "_blank", "width=1050,height=760");
  if (!win) return false;
  win.opener=null;
  const doc=win.document;
  doc.title=title;
  const style=doc.createElement("style");
  style.textContent=css;
  doc.head.append(style);
  doc.body.append(doc.importNode(source,true));
  const images=Array.from(doc.images).filter(img=>!img.complete);
  const ready=Promise.all(images.map(img=>new Promise(resolve=>{
    img.addEventListener("load",resolve,{once:true});
    img.addEventListener("error",resolve,{once:true});
  })));
  void Promise.race([ready,new Promise(resolve=>setTimeout(resolve,2500))]).then(()=>{
    if(!win.closed){win.focus();win.print();}
  });
  return true;
}

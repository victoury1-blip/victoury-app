import qrcode from 'qrcode-generator';
import { supabase } from '../lib/supabase';
import { esc } from '../lib/htmlUtils';

function getShopConfig() {
  try { return JSON.parse(localStorage.getItem('victoury_shop_config') || '{}'); } catch { return {}; }
}

function generateQRCodeSVG(text, size = 120) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text));
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 2; // zone blanche obligatoire autour du QR
  const grid = count + quiet * 2;
  const cellSize = size / grid;

  const rects = [];
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (qr.isDark(y, x)) {
        rects.push(`<rect x="${(x + quiet) * cellSize}" y="${(y + quiet) * cellSize}" width="${cellSize}" height="${cellSize}" fill="black"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" fill="white"/>
    ${rects.join('')}
  </svg>`;
}

function buildLabelHTML(order, config) {
  const shopName = config.shopName || 'VICTOURY';
  const shopPhone = config.shopPhone || '';
  const shopNote = config.labelNote || '';
  const qrData = order.trackingNumber || order.id;
  const prods = order.products?.length ? order.products : [order.product];
  const echange = order.echange ? 'echange\\\\' : '';
  const date = order.dateAdded?.split(' ')[0] || new Date().toLocaleDateString('fr-MA');

  const logoHtml = config.logo
    ? `<img src="${esc(config.logo)}" alt="" style="height:80px;object-fit:contain" />`
    : `<span style="font-weight:900;font-size:22px;letter-spacing:1px">${esc(shopName)}</span>`;

  const noteHtml = order.noteLivraison
    ? `<div style="padding:4px 12px;border-bottom:1px solid #000"><span style="color:#dc2626;font-weight:700;font-size:13px">Note: </span><span style="font-size:12px;color:#333">${esc(order.noteLivraison)}</span></div>`
    : '';

  const shopNoteHtml = shopNote
    ? `<div style="padding:6px 12px;border-bottom:1px solid #000;font-size:11px;color:#333;line-height:1.4">${esc(shopNote)}</div>`
    : '';

  const prodsHtml = prods.filter(Boolean).map(p =>
    `<div style="font-size:13px;color:#333">- ${esc(p.name)}${p.color ? ' ' + esc(p.color) : ''}${p.size ? ' - ' + esc(p.size) : ''} (x${p.qty || 1})</div>`
  ).join('');

  return `<div class="label-page" style="width:378px;border:2px solid #000;font-family:'Times New Roman',Times,serif,sans-serif;padding:0;background:#fff">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:2px solid #000">
      <div style="display:flex;align-items:center;gap:8px">${logoHtml}</div>
      ${shopPhone ? `<div style="text-align:right;line-height:1.3"><span style="font-size:11px;font-weight:bold;color:#333">Service après-vente</span><br><span style="font-size:13px;color:#333">${esc(shopPhone)}</span></div>` : ''}
    </div>
    ${noteHtml}
    <div style="display:flex;border-bottom:1px solid #000">
      <div style="flex:1;padding:10px 12px;font-size:13px;line-height:1.7">
        <div><strong>Code</strong> <span style="margin-left:40px">:${esc(order.trackingNumber || order.id)}</span></div>
        <div><strong>Destinataire</strong> <span style="margin-left:8px">:${esc(echange)}${esc(order.recipient?.name)}</span></div>
        <div><strong>Téléphone</strong> <span style="margin-left:18px">:${esc(order.recipient?.phone)}</span></div>
        <div><strong>Adresse</strong> <span style="margin-left:30px">:${esc(order.recipient?.address)}</span></div>
        <div style="margin-top:6px"><strong>Ville</strong> <span style="margin-left:48px">:${esc(order.recipient?.city)}</span></div>
        <div><strong>Date d'envoi</strong> <span style="margin-left:4px">:${date}</span></div>
      </div>
      <div style="width:120px;display:flex;align-items:center;justify-content:center;border-left:1px solid #000;padding:8px">
        ${generateQRCodeSVG(qrData, 100)}
      </div>
    </div>
    ${shopNoteHtml}
    <div style="padding:10px 12px;display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div style="font-weight:900;font-size:14px;margin-bottom:4px">PRODUITS :</div>
        ${prodsHtml}
      </div>
      <div style="font-weight:900;font-size:28px;white-space:nowrap">Prix: ${Number(order.price || 0).toLocaleString('fr-MA')}</div>
    </div>
    <div style="border-top:1px solid #000;padding:6px 12px;text-align:center;font-size:11px;font-weight:700;font-style:italic;line-height:1.4;background:#000;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact">
      Merci pour votre confiance ! Nous sommes ravis de vous compter parmi nos clients.
    </div>
  </div>`;
}

export async function openLabelPage(orders) {
  let config = getShopConfig();
  try {
    const { data } = await supabase.from('settings').select('value').eq('key', 'victoury_shop_config').single();
    if (data?.value && Object.keys(data.value).length > 0) {
      config = data.value;
      localStorage.setItem('victoury_shop_config', JSON.stringify(config));
    }
  } catch {}

  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;left:-9999px;top:0;z-index:-1;';
  document.body.appendChild(container);

  const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700;800&display=swap';
  let link = document.querySelector(`link[href="${FONT_HREF}"]`);
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_HREF;
    document.head.appendChild(link);
    await new Promise(r => setTimeout(r, 500));
  }
  try { await Promise.race([document.fonts?.ready, new Promise(r => setTimeout(r, 1500))]); } catch { /* */ }

  const labelEls = [];
  for (const order of orders) {
    const div = document.createElement('div');
    div.innerHTML = buildLabelHTML(order, config);
    div.style.cssText = 'margin-bottom:10px;';
    container.appendChild(div);
    labelEls.push(div.firstElementChild);
  }

  await new Promise(r => setTimeout(r, 300));

  const { default: jsPDF } = await import('jspdf');
  const { default: html2canvas } = await import('html2canvas');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [100, 100] });

  for (let i = 0; i < labelEls.length; i++) {
    if (i > 0) pdf.addPage([100, 100]);
    const canvas = await html2canvas(labelEls[i], { scale: 2, useCORS: true, backgroundColor: '#fff' });
    const imgData = canvas.toDataURL('image/png');
    const ratio = canvas.height / canvas.width;
    const w = 96;
    const h = w * ratio;
    pdf.addImage(imgData, 'PNG', 2, 2, w, Math.min(h, 96));
  }

  document.body.removeChild(container);

  const now = new Date();
  const ts = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  // Impression DIRECTE : le PDF est chargé dans un cadre invisible et la
  // fenêtre « Imprimer » s'ouvre, sans téléchargement ni clic en plus.
  // En cas d'échec (navigateur qui refuse), repli sur le téléchargement.
  if (!imprimerPdf(pdf)) pdf.save(`etiquettes_commandes_${ts}.pdf`);
}

function imprimerPdf(pdf) {
  try {
    const url = URL.createObjectURL(pdf.output('blob'));
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    frame.src = url;
    frame.onload = () => {
      setTimeout(() => {
        try { frame.contentWindow.focus(); frame.contentWindow.print(); }
        catch { window.open(url, '_blank'); }
      }, 300);
      // Nettoyage bien après la fermeture de la fenêtre d'impression.
      setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 10 * 60 * 1000);
    };
    document.body.appendChild(frame);
    return true;
  } catch { return false; }
}

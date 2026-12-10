/**
 * Official Installment Contract & Schedule Generator
 * Generates an official printable contract with company seal, QR verification, and payment schedule.
 */

import { Order } from '../types';
import { formatPrice } from '../utils/calculator';

// Buyurtma maydonlari (ism, manzil, tovar nomi) mijoz tomonidan kiritiladi va yangi oynaga
// document.write orqali yoziladi. Bu oyna sayt bilan bir xil origin'da ishlaydi, shuning uchun
// ekranlanmagan HTML admin sessiyasida XSS'ga olib keladi.
const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// 31-yanvar + 1 oy => 3-mart bo'lib ketmasligi uchun kunni oy oxiriga qisqartirish
const addMonthsClamped = (base: Date, monthsToAdd: number): Date => {
  const d = new Date(base);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + monthsToAdd);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
};

// Sanani tanlangan tilda DD.MM.YYYY ko'rinishida (brauzerlarda 'uz-UZ' lokali turlicha chiqadi)
const formatDate = (d: Date): string =>
  `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;

/** Shartnoma oynasi ochilsa true, brauzer pop-up'ni bloklasa false qaytaradi */
export const generateAndPrintContract = (order: Order, lang: 'uz' | 'ru' = 'uz'): boolean => {
  const isRu = lang === 'ru';
  const isInstallment = order.paymentMode !== 'full';
  const contractNumber = escapeHtml(order.contractNumber || `ELR-${Date.now().toString().slice(-6)}`);
  const parsedCreated = new Date(order.createdAt || Date.now());
  const startDate = Number.isNaN(parsedCreated.getTime()) ? new Date() : parsedCreated;
  const dateStr = formatDate(startDate);
  const totalPrice = Math.max(0, Number(order.totalPrice) || 0);
  const months = Math.max(1, Math.floor(Number(order.installmentMonths) || 12));
  const monthlyAmount = Math.max(0, Math.round(Number(order.monthlyPayment) || totalPrice / months));
  const customerName = escapeHtml(order.customerName || (isRu ? 'Клиент' : 'Mijoz'));

  // Ustamali (0-0-12 bo'lmagan) tovarlarda oylik × muddat naqd narxdan katta bo'ladi.
  // Yaxlitlash farqi (har oyga ≤ 1 so'm) ustama hisoblanmaydi.
  const hasMarkup = isInstallment && monthlyAmount * months - totalPrice > months;
  const scheduleTotal = hasMarkup ? monthlyAmount * months : totalPrice;

  // Generate schedule rows
  let scheduleRowsHtml = '';

  if (isInstallment) {
    let paid = 0;
    for (let i = 1; i <= months; i++) {
      const payDate = addMonthsClamped(startDate, i);
      const dateFormatted = formatDate(payDate);
      // Oxirgi oyda yaxlitlash qoldig'i yopiladi — to'lovlar yig'indisi jami summaga teng bo'ladi
      const amount = i === months ? Math.max(0, scheduleTotal - paid) : Math.min(monthlyAmount, Math.max(0, scheduleTotal - paid));
      paid += amount;
      const remaining = Math.max(0, scheduleTotal - paid);

      scheduleRowsHtml += `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
        <td style="padding: 6px 8px; font-weight: bold; text-align: center;">${isRu ? `${i}-й месяц` : `${i}-oy`}</td>
        <td style="padding: 6px 8px; text-align: center;">${dateFormatted}</td>
        <td style="padding: 6px 8px; font-weight: 700; color: #640199; text-align: right;">${formatPrice(amount, true, lang)}</td>
        <td style="padding: 6px 8px; text-align: right; color: #64748b;">${formatPrice(remaining, true, lang)}</td>
        <td style="padding: 6px 8px; text-align: center; color: #059669; font-weight: 600;">${isRu ? 'Запланировано' : 'Rejalashtirilgan'}</td>
      </tr>
    `;
    }
  }

  // Generate items list
  let itemsHtml = '';
  (order.items || []).forEach((item, idx) => {
    itemsHtml += `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 12px;">
        <td style="padding: 8px; text-align: center;">${idx + 1}</td>
        <td style="padding: 8px; font-weight: 600;">${escapeHtml(item.title)}</td>
        <td style="padding: 8px; text-align: center;">${escapeHtml(item.quantity)} ${isRu ? 'шт' : 'dona'}</td>
        <td style="padding: 8px; text-align: right; font-weight: bold;">${formatPrice((Number(item.price) || 0) * (Number(item.quantity) || 1), true, lang)}</td>
      </tr>
    `;
  });

  const printWindow = window.open('', '_blank', 'width=900,height=800');
  if (!printWindow) {
    console.warn("Pop-up blocked. Please allow pop-ups for contract printing.");
    return false;
  }

  const contractTitle = isInstallment
    ? (isRu ? `ДОГОВОР РАССРОЧКИ № ${contractNumber}` : `MUDDATLI TO'LOV VA NASIYA SAVDO SHARTNOMASI № ${contractNumber}`)
    : (isRu ? `ДОГОВОР КУПЛИ-ПРОДАЖИ № ${contractNumber}` : `OLDI-SOTDI SHARTNOMASI № ${contractNumber}`);

  const scheduleSectionHtml = isInstallment
    ? `
      <h4 style="margin: 15px 0 8px 0; color: #1e1b4b;">${
        isRu
          ? `2. График рассрочки (${months} мес${hasMarkup ? '' : ', 0% переплаты'}):`
          : `2. Muddatli to'lov grafigi (${months} oy${hasMarkup ? '' : ', 0% ustama bilan'}):`
      }</h4>
      <table>
        <thead>
          <tr>
            <th style="width: 60px; text-align: center;">${isRu ? 'Месяц' : 'Oy'}</th>
            <th style="text-align: center;">${isRu ? 'Срок оплаты' : "To'lov muddati"}</th>
            <th style="text-align: right;">${isRu ? 'Сумма платежа' : "Oylik to'lov summasi"}</th>
            <th style="text-align: right;">${isRu ? 'Остаток' : 'Qoldiq summa'}</th>
            <th style="width: 120px; text-align: center;">${isRu ? 'Статус' : 'Holat'}</th>
          </tr>
        </thead>
        <tbody>
          ${scheduleRowsHtml}
        </tbody>
      </table>`
    : `
      <h4 style="margin: 15px 0 8px 0; color: #1e1b4b;">${isRu ? '2. Условия оплаты:' : "2. To'lov shartlari:"}</h4>
      <div class="box">${
        isRu
          ? 'Полная единовременная оплата (онлайн или наличными при получении). Рассрочка не применяется.'
          : "To'liq bir martalik to'lov (onlayn yoki qabul qilganda naqd). Muddatli to'lov qo'llanilmaydi."
      }</div>`;

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="${lang}">
    <head>
      <meta charset="UTF-8">
      <title>${isRu ? 'Договор' : 'Shartnoma'}_${contractNumber}_Elrizo_Nasiya</title>
      <style>
        @page { size: A4; margin: 15mm; }
        body {
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          color: #0f172a;
          margin: 0;
          padding: 20px;
          background: #fff;
          font-size: 12px;
          line-height: 1.5;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 2px solid #640199;
          padding-bottom: 15px;
          margin-bottom: 20px;
        }
        .logo {
          font-size: 24px;
          font-weight: 900;
          color: #640199;
          letter-spacing: -0.5px;
        }
        .contract-title {
          text-align: center;
          margin: 15px 0;
          font-size: 16px;
          font-weight: 800;
          text-transform: uppercase;
          color: #1e1b4b;
        }
        .box {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 12px;
          margin-bottom: 15px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 15px;
        }
        th {
          background: #f1f5f9;
          padding: 8px;
          text-align: left;
          font-size: 11px;
          font-weight: 700;
          border-bottom: 2px solid #cbd5e1;
        }
        .seal-box {
          display: flex;
          justify-content: space-between;
          margin-top: 30px;
          padding-top: 15px;
          border-top: 1px dashed #cbd5e1;
        }
        .seal-stamp {
          width: 110px;
          height: 110px;
          border: 3px double #059669;
          border-radius: 50%;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #059669;
          font-size: 9px;
          font-weight: 900;
          text-align: center;
          transform: rotate(-12deg);
        }
        .btn-print {
          background: #640199;
          color: #fff;
          padding: 10px 20px;
          border: none;
          border-radius: 6px;
          font-weight: bold;
          cursor: pointer;
          font-size: 14px;
          margin-bottom: 20px;
        }
        @media print {
          .no-print { display: none !important; }
          body { padding: 0; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="text-align: right;">
        <button class="btn-print" onclick="window.print()">${isRu ? '🖨️ Распечатать договор / Сохранить в PDF' : '🖨️ Shartnomani chop etish / PDF saqlash'}</button>
      </div>

      <div class="header">
        <div>
          <div class="logo">ELRIZO NASIYA</div>
          <div style="font-size: 11px; color: #64748b;">"ELRIZO SAVDO" MCHJ | ${isRu ? 'г. Наманган, Янгикурганский р-н' : "Namangan shahri, Yangiqo'rg'on tumani"}</div>
          <div style="font-size: 11px; color: #64748b;">Tel: +998 94 333 55 22 | Telegram: @yahyo0526 | ${isRu ? 'Сайт:' : 'Veb-sayt:'} elrizonasiya.vercel.app</div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 13px; font-weight: 800; color: #640199;">${isRu ? 'ДОГОВОР:' : 'SHARTNOMA:'} ${contractNumber}</div>
          <div style="font-size: 11px; color: #475569;">${isRu ? 'Дата:' : 'Sana:'} ${dateStr}</div>
          <div style="font-size: 10px; background: #ecfdf5; color: #047857; font-weight: 700; padding: 2px 6px; border-radius: 4px; display: inline-block; margin-top: 4px;">${isRu ? 'ПОДТВЕРЖДЕН И АКТИВЕН' : 'TASDIQLANGAN & AKTIV'}</div>
        </div>
      </div>

      <div class="contract-title">
        ${contractTitle}
      </div>

      <div class="box">
        <table style="margin: 0; font-size: 12px;">
          <tr>
            <td style="width: 50%; vertical-align: top;">
              <strong>${isRu ? 'ПРОДАВЕЦ:' : 'SOTUVCHI:'}</strong><br>
              "ELRIZO SAVDO" MCHJ<br>
              STIR / INN: 308945124<br>
              H/R: 20208000900123456001<br>
              ${isRu ? 'Банк: АО "Ипотека Банк", Ташкентский филиал' : 'Bank: AT "Ipoteka Bank" Toshkent filiali'}<br>
              MFO: 00424
            </td>
            <td style="width: 50%; vertical-align: top;">
              <strong>${isRu ? 'ПОКУПАТЕЛЬ:' : 'XARIDOR:'}</strong><br>
              ${isRu ? 'Ф.И.О:' : 'F.I.Sh:'} <b>${customerName}</b><br>
              ${isRu ? 'ПИНФЛ:' : 'JShShIR (PINFL):'} <b>${escapeHtml(order.pinfl || '—')}</b><br>
              ${isRu ? 'Телефон:' : 'Telefon:'} <b>${escapeHtml(order.customerPhone || '-')}</b><br>
              ${isRu ? 'Адрес:' : 'Manzil:'} <b>${escapeHtml(order.deliveryAddress || (isRu ? 'Узбекистан' : "O'zbekiston"))}</b>
            </td>
          </tr>
        </table>
      </div>

      <h4 style="margin: 15px 0 8px 0; color: #1e1b4b;">${isRu ? '1. Приобретенные товары:' : '1. Xarid qilingan tovarlar:'}</h4>
      <table>
        <thead>
          <tr>
            <th style="width: 40px; text-align: center;">№</th>
            <th>${isRu ? 'Наименование товара' : 'Tovar nomi'}</th>
            <th style="width: 80px; text-align: center;">${isRu ? 'Количество' : 'Miqdori'}</th>
            <th style="width: 140px; text-align: right;">${isRu ? 'Общая стоимость' : 'Umumiy qiymati'}</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml || `
            <tr>
              <td style="padding: 8px; text-align: center;">1</td>
              <td style="padding: 8px; font-weight: 600;">${isRu ? 'Товары по заказу' : 'Buyurtma tovarlari'}</td>
              <td style="padding: 8px; text-align: center;">1 ${isRu ? 'шт' : 'dona'}</td>
              <td style="padding: 8px; text-align: right; font-weight: bold;">${formatPrice(order.totalPrice, true, lang)}</td>
            </tr>
          `}
        </tbody>
      </table>

      ${scheduleSectionHtml}

      <div style="display: flex; justify-content: space-between; background: #faf5ff; border: 1px solid #d8b4fe; padding: 10px 14px; border-radius: 8px; font-weight: bold; margin-bottom: 20px;">
        <span style="color: #640199;">${isRu ? 'Итоговая сумма к оплате:' : "Jami to'lov miqdori:"}</span>
        <span style="font-size: 14px; color: #640199;">${formatPrice(scheduleTotal, true, lang)}</span>
      </div>

      <div class="seal-box">
        <div>
          <p><strong>${isRu ? 'Представитель продавца:' : 'Sotuvchi vakili:'}</strong></p>
          <p style="margin-top: 30px;">${isRu ? 'Директор:' : 'Direktor:'} ________________ / O. Jo'rayev /</p>
        </div>

        <div class="seal-stamp">
          <div>O'ZBEKISTON</div>
          <div style="font-size: 10px; margin: 2px 0;">* ELRIZO *</div>
          <div>${isRu ? 'ПЕЧАТЬ' : 'MUHR UCHUN'}</div>
          <div style="font-size: 8px;">№ 308945124</div>
        </div>

        <div>
          <p><strong>${isRu ? 'Покупатель:' : 'Xaridor:'}</strong></p>
          <p style="margin-top: 30px;">${isRu ? 'Подпись:' : 'Imzo:'} ________________ / ${customerName} /</p>
        </div>
      </div>

      <div style="margin-top: 25px; text-align: center; font-size: 10px; color: #94a3b8;">
        ${isRu 
          ? 'Настоящий договор составлен в соответствии с Законом Республики Узбекистан "Об электронной коммерции" и имеет юридическую силу.' 
          : "Ushbu shartnoma O'zbekiston Respublikasining \"Elektron tijorat to'g'risida\"gi qonuniga muvofiq tuzilgan va yuridik kuchga ega."}
      </div>
    </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
  return true;
};

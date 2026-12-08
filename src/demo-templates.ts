/**
 * Contract templates for the demo. Fill-in places are Ophx template fields; field ids are
 * unique within a template. Simplified samples, not legal advice.
 */

export type DemoLang = 'en' | 'ru'

export interface DemoTemplate {
  id: string
  title: string
  description: string
  html: string
}

/** Inline template field, required unless `required` is false. */
function field(id: string, label: string, required = true): string {
  const requiredAttribute = required ? ' data-ophx-required="true"' : ''
  return `<span class="ophx-field" contenteditable="true" data-ophx-field="${id}" data-ophx-label="${label}"${requiredAttribute}></span>`
}

function party(id: string, role: string, lang: DemoLang): string {
  const name = lang === 'ru' ? 'наименование' : 'name'
  const inn = lang === 'ru' ? 'ИНН' : 'TIN'
  const address = lang === 'ru' ? 'Адрес' : 'Address'
  return `<p>${field(`${id}_name`, `${role}: ${name}`)}</p>
    <p>${inn}: ${field(`${id}_inn`, `${role}: ${inn}`)}</p>
    <p>${address}: ${field(`${id}_address`, `${role}: ${address}`)}</p>`
}

function signatures(left: [string, string], right: [string, string], lang: DemoLang): string {
  return `<h2>${lang === 'ru' ? 'Реквизиты сторон' : 'Party details'}</h2>
<table>
  <tr><th>${left[1]}</th><th>${right[1]}</th></tr>
  <tr><td>${party(left[0], left[1], lang)}</td><td>${party(right[0], right[1], lang)}</td></tr>
</table>`
}

const EN_TEMPLATES: DemoTemplate[] = [
  {
    id: 'supply',
    title: 'Supply agreement',
    description: 'Goods per specification, prepayment',
    html: `<h1>Supply agreement No. ${field('number', 'Number')}</h1>
<p>${field('city', 'City')}, ${field('date', 'Date')}</p>
<p>${field('supplier', 'Supplier')}, hereinafter the "Supplier", and ${field('buyer', 'Buyer')}, hereinafter the "Buyer", have entered into this agreement as follows.</p>
<h2>1. Subject of the agreement</h2>
<p>The Supplier shall transfer the goods into the Buyer's ownership, and the Buyer shall accept and pay for them.</p>
<table>
  <tr><th>Goods</th><th>Quantity</th><th>Price</th></tr>
  <tr><td><p>${field('item_name', 'Name')}</p></td><td><p>${field('item_qty', 'Quantity')}</p></td><td><p>${field('item_price', 'Price')}</p></td></tr>
</table>
<h2>2. Payment and delivery</h2>
<p>The total price of the goods is ${field('total', 'Total')}. Prepayment of ${field('prepay', 'Prepayment, %')}% shall be made within 5 business days from the date of signing.</p>
<p>Delivery term: ${field('delivery_term', 'Delivery term')}, to: ${field('delivery_address', 'Delivery address')}.</p>
<h2>3. Liability</h2>
<p>For late payment or delivery the party at fault shall pay a penalty of ${field('penalty', 'Penalty, %', false)}% of the overdue amount for each day of delay.</p>
${signatures(['supplier', 'Supplier'], ['buyer', 'Buyer'], 'en')}`,
  },
  {
    id: 'services',
    title: 'Service agreement',
    description: 'Services accepted by act',
    html: `<h1>Service agreement No. ${field('number', 'Number')}</h1>
<p>${field('city', 'City')}, ${field('date', 'Date')}</p>
<p>${field('contractor', 'Contractor')}, hereinafter the "Contractor", and ${field('customer', 'Customer')}, hereinafter the "Customer", have entered into this agreement as follows.</p>
<h2>1. Subject of the agreement</h2>
<p>The Contractor shall provide the Customer with the following services: ${field('services', 'Scope of services')}, and the Customer shall accept and pay for them.</p>
<p>Service period: from ${field('start', 'Start')} to ${field('end', 'End')}.</p>
<h2>2. Price and payment</h2>
<p>The price of the services is ${field('price', 'Price')}. Payment within ${field('pay_days', 'Days to pay')} business days after the act is signed.</p>
<h2>3. Acceptance</h2>
<p>The Customer shall sign the act or send a reasoned refusal within 5 business days. If there is no response, the services are deemed accepted.</p>
${signatures(['contractor', 'Contractor'], ['customer', 'Customer'], 'en')}`,
  },
]

const RU_TEMPLATES: DemoTemplate[] = [
  {
    id: 'supply',
    title: 'Договор поставки',
    description: 'Товар по спецификации, предоплата',
    html: `<h1>Договор поставки № ${field('number', 'Номер')}</h1>
<p>г. ${field('city', 'Город')}, ${field('date', 'Дата')}</p>
<p>${field('supplier', 'Поставщик')}, именуемый в дальнейшем «Поставщик», и ${field('buyer', 'Покупатель')}, именуемый в дальнейшем «Покупатель», заключили настоящий договор о нижеследующем.</p>
<h2>1. Предмет договора</h2>
<p>Поставщик обязуется передать в собственность Покупателя товар, а Покупатель — принять и оплатить его.</p>
<table>
  <tr><th>Товар</th><th>Количество</th><th>Цена, ₽</th></tr>
  <tr><td><p>${field('item_name', 'Наименование')}</p></td><td><p>${field('item_qty', 'Количество')}</p></td><td><p>${field('item_price', 'Цена')}</p></td></tr>
</table>
<h2>2. Оплата и поставка</h2>
<p>Общая стоимость товара — ${field('total', 'Сумма, ₽')} рублей. Предоплата ${field('prepay', 'Предоплата, %')}% вносится в течение 5 рабочих дней с даты подписания договора.</p>
<p>Срок поставки — ${field('delivery_term', 'Срок поставки')}, по адресу: ${field('delivery_address', 'Адрес поставки')}.</p>
<h2>3. Ответственность</h2>
<p>За просрочку оплаты или поставки виновная сторона уплачивает неустойку ${field('penalty', 'Неустойка, %', false)}% от суммы просроченного обязательства за каждый день просрочки.</p>
${signatures(['supplier', 'Поставщик'], ['buyer', 'Покупатель'], 'ru')}`,
  },
  {
    id: 'services',
    title: 'Договор оказания услуг',
    description: 'Услуги с приёмкой по акту',
    html: `<h1>Договор оказания услуг № ${field('number', 'Номер')}</h1>
<p>г. ${field('city', 'Город')}, ${field('date', 'Дата')}</p>
<p>${field('contractor', 'Исполнитель')}, именуемый в дальнейшем «Исполнитель», и ${field('customer', 'Заказчик')}, именуемый в дальнейшем «Заказчик», заключили настоящий договор о нижеследующем.</p>
<h2>1. Предмет договора</h2>
<p>Исполнитель обязуется оказать Заказчику следующие услуги: ${field('services', 'Перечень услуг')}, а Заказчик — принять и оплатить их.</p>
<p>Срок оказания услуг: с ${field('start', 'Начало')} по ${field('end', 'Окончание')}.</p>
<h2>2. Стоимость и оплата</h2>
<p>Стоимость услуг — ${field('price', 'Стоимость, ₽')} рублей. Оплата в течение ${field('pay_days', 'Дней на оплату')} рабочих дней после подписания акта.</p>
<h2>3. Приёмка</h2>
<p>Заказчик в течение 5 рабочих дней подписывает акт или направляет мотивированный отказ. Если ответа нет, услуги считаются принятыми.</p>
${signatures(['contractor', 'Исполнитель'], ['customer', 'Заказчик'], 'ru')}`,
  },
]

export function getDemoTemplates(lang: DemoLang): DemoTemplate[] {
  return lang === 'ru' ? RU_TEMPLATES : EN_TEMPLATES
}

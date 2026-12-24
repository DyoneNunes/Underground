import type { BagItem } from '@/components/store/BagDrawer';

export type DeliveryMode = 'entrega' | 'retirada';

export interface OrderDetails {
  name: string;
  mode: DeliveryMode;
  street: string;
  district: string;
  city: string;
  extra: string;
}

export const EMPTY_DETAILS: OrderDetails = {
  name: '',
  mode: 'entrega',
  street: '',
  district: '',
  city: '',
  extra: '',
};

export type OrderErrors = Partial<Record<keyof OrderDetails, string>>;

export function validateDetails(d: OrderDetails): OrderErrors {
  const errors: OrderErrors = {};
  if (d.name.trim().length < 2) errors.name = 'Escreva seu nome';
  if (d.mode === 'entrega') {
    if (d.street.trim().length < 4) errors.street = 'Escreva a rua e o número';
    if (d.district.trim().length < 2) errors.district = 'Escreva o bairro';
    if (d.city.trim().length < 2) errors.city = 'Escreva a cidade';
  }
  return errors;
}

/** Digits for a wa.me link, or null: orders carry personal data and must never go to a made-up number. */
export function whatsappDigits(raw?: string | null): string | null {
  const digits = (raw || '').replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length < 10) return null;
  // Area code + number, typed without the country
  return digits.length <= 11 ? `55${digits}` : digits;
}

const clean = (value: string) => value.replace(/\s+/g, ' ').replace(/[*_~`]/g, '').trim();

export function orderMessage(opts: {
  bag: BagItem[];
  details: OrderDetails;
  storeAddress?: string | null;
  formatPrice: (value: number) => string;
}): string {
  const { bag, details, storeAddress, formatPrice } = opts;
  const lines = ['*Novo pedido na Loja Underground 027*', '', `*Nome:* ${clean(details.name)}`];
  if (details.mode === 'entrega') {
    lines.push('*Recebimento:* Entrega');
    lines.push(`*Endereço:* ${[details.street, details.district, details.city].map(clean).join(', ')}`);
    if (details.extra.trim()) lines.push(`*Complemento:* ${clean(details.extra)}`);
  } else {
    lines.push('*Recebimento:* Retirada na loja');
    lines.push(`*Endereço da retirada:* ${storeAddress?.trim() || 'a combinar'}`);
  }
  lines.push('', bag.length === 1 ? '*Peça*' : '*Peças*');
  bag.forEach((item, i) => {
    lines.push(
      `${i + 1}. ${item.product.name}`,
      `    Tamanho: ${item.size}`,
      `    Quantidade: ${item.quantity}`,
      `    Valor: ${formatPrice(item.product.price * item.quantity)}`
    );
  });
  const total = bag.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  lines.push('', `*Total das peças:* ${formatPrice(total)}`);
  return lines.join('\n');
}

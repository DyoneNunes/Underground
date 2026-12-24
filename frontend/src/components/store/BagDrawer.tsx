'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Product } from '@/types';
import { getImageUrl } from '@/lib/api';
import { useModalDialog, usePresence } from '@/lib/useModalDialog';
import {
  EMPTY_DETAILS,
  OrderDetails,
  OrderErrors,
  validateDetails,
} from '@/lib/storeOrder';
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  MapPinIcon,
  MessageCircleIcon,
  MinusIcon,
  PlusIcon,
  ShoppingBagIcon,
  XIcon,
} from '@/components/shared/Icons';
import styles from './BagDrawer.module.css';

export interface BagItem {
  /** Stays the same when the size changes, so the row and its focus survive. */
  id: string;
  product: Product;
  size: string;
  quantity: number;
}

const EXIT_MS = 240;
const ITEM_EXIT_MS = 200;
const UNDO_MS = 6000;
const MAX_QUANTITY = 20;

const isSamePiece = (a: BagItem, b: BagItem) => a.product.id === b.product.id && a.size === b.size;
const sizesOf = (product: Product) =>
  (product.sizes || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
const countOf = (bag: BagItem[]) => bag.reduce((sum, item) => sum + item.quantity, 0);

interface BagButtonProps {
  bag: BagItem[];
  onOpen: () => void;
}

export function BagButton({ bag, onOpen }: BagButtonProps) {
  const count = countOf(bag);
  return (
    <button
      type="button"
      className={styles.trigger}
      data-empty={count === 0}
      onClick={onOpen}
      aria-label={`Abrir mochila com ${count} ${count === 1 ? 'item' : 'itens'}`}
      data-magnetic="0.2"
    >
      <span className={styles.triggerIcon}>
        <ShoppingBagIcon size={19} />
      </span>
      <span className={styles.triggerLabel}>Mochila</span>
      {/* A new key replays the entrance, so the number visibly reacts to each change */}
      <span key={count} className={styles.triggerCount}>
        {count}
      </span>
    </button>
  );
}

interface BagDrawerProps {
  open: boolean;
  bag: BagItem[];
  onChange: (bag: BagItem[]) => void;
  onClose: () => void;
  onBrowse: () => void;
  onCheckout: (details: OrderDetails) => void;
  /** False while the store has no WhatsApp number registered. */
  canOrder: boolean;
  storeAddress?: string | null;
  formatPrice: (value: number) => string;
}

export function BagDrawer({
  open,
  bag,
  onChange,
  onClose,
  onBrowse,
  onCheckout,
  canOrder,
  storeAddress,
  formatPrice,
}: BagDrawerProps) {
  const mounted = usePresence(open, EXIT_MS);
  const sheetRef = useModalDialog<HTMLElement>(open, onClose);
  const undoRef = useRef<HTMLButtonElement | null>(null);
  const drag = useRef<{ id: number; startY: number; lastY: number; lastT: number; speed: number } | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [step, setStep] = useState<'items' | 'details'>('items');
  const [details, setDetails] = useState<OrderDetails>(EMPTY_DETAILS);
  const [errors, setErrors] = useState<OrderErrors>({});
  const formRef = useRef<HTMLFormElement | null>(null);
  const [removed, setRemoved] = useState<{ item: BagItem; index: number } | null>(null);

  // The exit animation finishes before the item really goes
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => {
      const index = bag.findIndex((item) => item.id === leaving);
      if (index >= 0) {
        setRemoved({ item: bag[index], index });
        onChange(bag.filter((_, i) => i !== index));
      }
      setLeaving(null);
    }, ITEM_EXIT_MS);
    return () => clearTimeout(timer);
  }, [leaving, bag, onChange]);

  useEffect(() => {
    if (!removed) return;
    // The button that had focus is gone with its item
    undoRef.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  // The button that had focus belongs to the step that just left
  useEffect(() => {
    if (step === 'details') formRef.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [step]);

  if (!mounted) {
    if (step !== 'items') setStep('items');
    return null;
  }

  const onDetails = step === 'details' && bag.length > 0;

  const setField = (field: keyof OrderDetails, value: string) => {
    setDetails((d) => ({ ...d, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateDetails(details);
    setErrors(found);
    const first = (['name', 'street', 'district', 'city'] as const).find((f) => found[f]);
    if (first) {
      formRef.current?.querySelector<HTMLInputElement>(`#order-${first}`)?.focus();
      return;
    }
    onCheckout(details);
  };

  const field = (
    name: 'name' | 'street' | 'district' | 'city' | 'extra',
    label: string,
    autoComplete: string,
    placeholder: string
  ) => (
    <div className={styles.field}>
      <label htmlFor={`order-${name}`}>{label}</label>
      <input
        id={`order-${name}`}
        type="text"
        value={details[name]}
        onChange={(e) => setField(name, e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        maxLength={120}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `order-${name}-error` : undefined}
      />
      {errors[name] && (
        <p id={`order-${name}-error`} className={styles.fieldError}>
          {errors[name]}
        </p>
      )}
    </div>
  );

  const count = countOf(bag);
  const total = bag.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const setQuantity = (key: string, quantity: number) =>
    onChange(bag.map((item) => (item.id === key ? { ...item, quantity } : item)));

  const setSize = (key: string, size: string) => {
    const from = bag.find((item) => item.id === key);
    if (!from || from.size === size) return;
    const twin = bag.find((item) => item.product.id === from.product.id && item.size === size);
    onChange(
      twin
        ? bag
            .filter((item) => item !== twin)
            .map((item) =>
              item === from
                ? { ...item, size, quantity: Math.min(MAX_QUANTITY, twin.quantity + from.quantity) }
                : item
            )
        : bag.map((item) => (item === from ? { ...item, size } : item))
    );
  };

  const undo = () => {
    if (!removed) return;
    const { item, index } = removed;
    const twin = bag.some((other) => isSamePiece(other, item));
    onChange(
      twin
        ? bag.map((other) =>
            isSamePiece(other, item)
              ? { ...other, quantity: Math.min(MAX_QUANTITY, other.quantity + item.quantity) }
              : other
          )
        : [...bag.slice(0, index), item, ...bag.slice(index)]
    );
    setRemoved(null);
    sheetRef.current?.querySelector<HTMLElement>('[data-dialog-close]')?.focus({ preventScroll: true });
  };

  // On phones the sheet follows the finger from its header and closes on a pull or a flick
  const onDragStart = (e: React.PointerEvent) => {
    if (drag.current || e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button')) return;
    if (!window.matchMedia('(max-width: 640px)').matches) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, speed: 0 };
  };
  const onDragMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const sheet = sheetRef.current;
    if (!d || d.id !== e.pointerId || !sheet) return;
    const elapsed = e.timeStamp - d.lastT;
    if (elapsed > 0) d.speed = (e.clientY - d.lastY) / elapsed;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    const offset = e.clientY - d.startY;
    sheet.style.transition = 'none';
    // Pulling up meets growing resistance instead of a wall
    sheet.style.transform = `translateY(${offset > 0 ? offset : offset / (1 - offset / 60)}px)`;
  };
  const onDragEnd = (e: React.PointerEvent) => {
    const d = drag.current;
    const sheet = sheetRef.current;
    if (!d || d.id !== e.pointerId || !sheet) return;
    drag.current = null;
    const offset = e.clientY - d.startY;
    sheet.style.transition = '';
    sheet.style.transform = '';
    const flick = d.speed > 0.4 && offset > 10;
    if (e.type !== 'pointercancel' && (flick || offset > sheet.offsetHeight * 0.3)) onClose();
  };

  return (
    <div
      className={styles.backdrop}
      data-closing={!open}
      data-lenis-prevent
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        ref={sheetRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bag-title"
      >
        <header
          className={styles.header}
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        >
          <span className={styles.grabber} aria-hidden="true" />
          {onDetails && (
            <button
              type="button"
              className={styles.close}
              onClick={() => setStep('items')}
              aria-label="Voltar para as peças"
            >
              <ChevronLeftIcon size={18} />
            </button>
          )}
          <div className={styles.heading}>
            <h2 id="bag-title" className={styles.title}>
              {onDetails ? 'Seus dados' : 'Sua mochila'}
            </h2>
            <p className={styles.subtitle}>
              {count === 0 ? 'Nenhuma peça ainda' : `${count} ${count === 1 ? 'peça' : 'peças'} no pedido`}
            </p>
          </div>
          <button
            type="button"
            className={styles.close}
            data-dialog-close
            onClick={onClose}
            aria-label="Fechar mochila"
          >
            <XIcon size={18} />
          </button>
        </header>

        {bag.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <ShoppingBagIcon size={38} />
            </span>
            <p className={styles.emptyTitle}>Tem espaço de sobra aqui</p>
            <p className={styles.emptyText}>Escolha uma peça e um tamanho para começar seu pedido.</p>
            <button type="button" className={styles.browse} onClick={onBrowse}>
              Ver peças
              <ArrowRightIcon size={17} />
            </button>
          </div>
        ) : onDetails ? (
          <form ref={formRef} id="order-form" className={styles.form} onSubmit={submit} noValidate>
            {field('name', 'Seu nome', 'name', 'Nome e sobrenome')}

            <fieldset className={styles.modes}>
              <legend>Como você quer receber?</legend>
              {(['entrega', 'retirada'] as const).map((mode) => (
                <label key={mode} className={styles.mode}>
                  <input
                    type="radio"
                    name="order-mode"
                    value={mode}
                    checked={details.mode === mode}
                    onChange={() => setField('mode', mode)}
                  />
                  <span>{mode === 'entrega' ? 'Entrega' : 'Retirada na loja'}</span>
                </label>
              ))}
            </fieldset>

            {details.mode === 'entrega' ? (
              <>
                {field('street', 'Rua e número', 'address-line1', 'Rua das Flores, 120')}
                {field('district', 'Bairro', 'address-level3', 'Centro')}
                {field('city', 'Cidade', 'address-level2', 'Vitória')}
                {field('extra', 'Complemento (opcional)', 'address-line2', 'Apto, bloco, ponto de referência')}
              </>
            ) : (
              <div className={styles.pickup}>
                <MapPinIcon size={19} />
                <p>{storeAddress || 'A loja combina o endereço da retirada com você no WhatsApp.'}</p>
              </div>
            )}
          </form>
        ) : (
          <ul className={styles.list}>
            {bag.map((item) => {
              const { id: key, product, size, quantity } = item;
              const thumb = getImageUrl(product.imageUrl);
              const sizes = sizesOf(product);
              return (
                <li key={key} className={styles.row} data-leaving={leaving === key}>
                  <div className={styles.rowClip}>
                    <article className={styles.item}>
                      <div className={styles.thumb}>
                        {thumb ? (
                          <img src={thumb} alt="" />
                        ) : (
                          <span style={{ backgroundColor: product.primaryColor }}>
                            <ShoppingBagIcon size={26} />
                          </span>
                        )}
                      </div>

                      <div className={styles.info}>
                        <div className={styles.nameRow}>
                          <h3 className={styles.name}>{product.name}</h3>
                          <button
                            type="button"
                            className={styles.remove}
                            onClick={() => setLeaving(key)}
                            aria-label={`Remover ${product.name}, tamanho ${size}`}
                          >
                            <XIcon size={15} />
                          </button>
                        </div>

                        {sizes.length > 1 ? (
                          <div className={styles.sizes} role="group" aria-label={`Tamanho de ${product.name}`}>
                            {sizes.map((option) => (
                              <button
                                key={option}
                                type="button"
                                className={styles.size}
                                aria-pressed={option === size}
                                onClick={() => setSize(key, option)}
                              >
                                {option}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className={styles.oneSize}>Tamanho {size}</p>
                        )}

                        <div className={styles.buyRow}>
                          <div className={styles.stepper} role="group" aria-label={`Quantidade de ${product.name}`}>
                            <button
                              type="button"
                              onClick={() => setQuantity(key, quantity - 1)}
                              disabled={quantity <= 1}
                              aria-label="Diminuir"
                            >
                              <MinusIcon size={15} />
                            </button>
                            <output aria-live="polite">{quantity}</output>
                            <button
                              type="button"
                              onClick={() => setQuantity(key, quantity + 1)}
                              disabled={quantity >= MAX_QUANTITY}
                              aria-label="Aumentar"
                            >
                              <PlusIcon size={15} />
                            </button>
                          </div>
                          <strong className={styles.price}>{formatPrice(product.price * quantity)}</strong>
                        </div>
                      </div>
                    </article>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {removed && (
          <div className={styles.undo} role="status">
            <span>{removed.item.product.name} saiu da mochila</span>
            <button ref={undoRef} type="button" onClick={undo}>
              Desfazer
            </button>
          </div>
        )}

        {bag.length > 0 && (
          <footer className={styles.footer}>
            <div className={styles.total}>
              <span>Total estimado</span>
              <strong aria-live="polite">{formatPrice(total)}</strong>
            </div>
            {onDetails ? (
              <button key="send" type="submit" form="order-form" className={styles.checkout}>
                <MessageCircleIcon size={19} />
                Enviar pedido no WhatsApp
              </button>
            ) : (
              <button
                key="next"
                type="button"
                className={styles.next}
                disabled={!canOrder}
                onClick={() => {
                  setRemoved(null);
                  setStep('details');
                }}
              >
                Continuar
                <ArrowRightIcon size={18} />
              </button>
            )}
            <p className={styles.note}>
              {!canOrder
                ? 'Os pedidos estão pausados: a loja ainda não cadastrou o WhatsApp.'
                : onDetails
                  ? 'O pedido abre pronto na conversa. Você confere antes de enviar.'
                  : 'Falta só dizer seu nome e como quer receber.'}
            </p>
          </footer>
        )}
      </aside>
    </div>
  );
}

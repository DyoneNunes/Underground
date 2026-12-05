'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import {
  BrandMark,
  EyeIcon,
  EyeOffIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  AlertCircleIcon,
} from '@/components/shared/Icons';
import styles from './page.module.css';

export default function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { token, user } = await api.login(email, password);
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));

      router.push('/admin');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Credenciais inválidas';
      setError(message || 'Credenciais inválidas');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.bgGrid} aria-hidden="true" />
      <div className={styles.bgGlow} aria-hidden="true" />

      <main className={styles.container}>
        <div className={styles.card}>
          <div className={styles.brandRow}>
            <BrandMark size={36} className={styles.mark} />
            <div className={styles.brandMeta}>
              <span className={styles.brandCode}>UNDERGROUND 027</span>
              <span className={styles.brandTag}>CMS MULTISSITE</span>
            </div>
          </div>

          <h1 className={styles.title}>Painel Administrativo</h1>
          <p className={styles.subtitle}>
            Entre com sua conta para gerenciar unidades, serviços, agenda e rádio.
          </p>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">
                Email
              </label>
              <input
                id="login-email"
                className="form-input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@udgink.com"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="login-password">
                Senha
              </label>
              <div className={styles.passwordWrap}>
                <input
                  id="login-password"
                  className={`form-input ${styles.passwordInput}`}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                />
                <button
                  type="button"
                  className={styles.eyeBtn}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
                </button>
              </div>
            </div>

            {error && (
              <div className={styles.error} role="alert">
                <AlertCircleIcon size={16} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className={`btn btn--accent ${styles.submitBtn}`}
              disabled={loading}
            >
              <span>{loading ? 'Autenticando...' : 'Entrar no Painel'}</span>
              {!loading && <ArrowRightIcon size={16} />}
            </button>
          </form>

          <div className={styles.footerRow}>
            <Link href="/" className={styles.backLink}>
              <ChevronLeftIcon size={15} />
              <span>Voltar ao portal</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

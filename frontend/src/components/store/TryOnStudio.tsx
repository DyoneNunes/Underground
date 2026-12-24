'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Product } from '@/types';
import { getImageUrl } from '@/lib/api';
import { useModalDialog, usePresence } from '@/lib/useModalDialog';
import { Product3DViewer } from './Product3DViewer';
import {
  analyzePersonInPhoto,
  BodyAnchors,
  compositeGarmentOnPerson,
  GarmentSource,
  NormPoint,
  PersonAnalysis,
  prepareProductPhotoCutout,
  render3DGarmentSnapshot,
  TryOnFitOptions,
} from './bodyTryOnEngine';
import { findBestFit } from './autoFit';
import { wornTopFor } from './wornGarment';
import {
  CameraIcon,
  UploadIcon,
  DownloadIcon,
  XIcon,
  RefreshIcon,
  ShoppingBagIcon,
  SparklesIcon,
} from '@/components/shared/Icons';
import styles from './TryOnStudio.module.css';

interface TryOnStudioProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  initialProduct: Product | null;
  accentColor: string;
  onAddToBag: (product: Product, size: string) => void;
}

type AnchorPinKey =
  | 'neck'
  | 'shoulderL'
  | 'shoulderR'
  | 'elbowL'
  | 'elbowR'
  | 'hipL'
  | 'hipR'
  | 'headCenter'
  | 'ankleL'
  | 'ankleR';

function getVisiblePinsForModel(modelType: string): { key: AnchorPinKey; label: string }[] {
  const t = (modelType || 'tshirt').toLowerCase();
  if (t === 'cap') {
    return [{ key: 'headCenter', label: 'Cabeça' }];
  }
  if (t === 'pants') {
    return [
      { key: 'hipL', label: 'Cintura E' },
      { key: 'hipR', label: 'Cintura D' },
      { key: 'ankleL', label: 'Barra E' },
      { key: 'ankleR', label: 'Barra D' },
    ];
  }
  return [
    { key: 'neck', label: 'Gola' },
    { key: 'shoulderL', label: 'Ombro E' },
    { key: 'shoulderR', label: 'Ombro D' },
    { key: 'elbowL', label: 'Manga E' },
    { key: 'elbowR', label: 'Manga D' },
    { key: 'hipL', label: 'Barra E' },
    { key: 'hipR', label: 'Barra D' },
  ];
}

export function TryOnStudio(props: TryOnStudioProps) {
  const mounted = usePresence(props.open, 200);
  if (!mounted) return null;
  const startingProduct = props.initialProduct || props.products[0] || null;
  if (!startingProduct) return null;

  return (
    <TryOnStudioInner
      key={startingProduct.id}
      {...props}
      startingProduct={startingProduct}
    />
  );
}

function TryOnStudioInner({
  open,
  onClose,
  products,
  startingProduct,
  accentColor,
  onAddToBag,
}: TryOnStudioProps & { startingProduct: Product }) {
  const [selectedProduct, setSelectedProduct] = useState<Product>(startingProduct);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [countdown, setCountdown] = useState<number | null>(null);

  // Person AI analysis + manual override anchors
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<PersonAnalysis | null>(null);
  const [anchors, setAnchors] = useState<BodyAnchors | null>(null);
  const [personImg, setPersonImg] = useState<HTMLImageElement | null>(null);
  const [garment, setGarment] = useState<GarmentSource | null>(null);
  const [preparingGarment, setPreparingGarment] = useState(false);

  // Fit & compositing controls
  const [sourceMode, setSourceMode] = useState<'3d' | 'photo'>('3d');
  const [bgRemoveStrength, setBgRemoveStrength] = useState(0.45);
  const [showPins, setShowPins] = useState(false);
  const [showBefore, setShowBefore] = useState(false);
  const [size, setSize] = useState('');
  const [exporting, setExporting] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const outCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draggingPinRef = useRef<AnchorPinKey | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const dialogRef = useModalDialog<HTMLDivElement>(open, onClose);

  const processLoadedPhoto = useCallback(async (dataUrl: string) => {
    setPhotoUrl(dataUrl);
    setAnalyzing(true);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      const result = await analyzePersonInPhoto(img);
      setPersonImg(img);
      setAnalysis(result);
      setAnchors(result.anchors);
    } catch (err) {
      console.error('Photo processing error:', err);
    } finally {
      setAnalyzing(false);
    }
  }, []);

  // Rebuild garment source canvas when product, detected yaw, or sourceMode changes
  useEffect(() => {
    let active = true;
    const frontUrl = getImageUrl(selectedProduct.imageUrl);
    const backUrl = selectedProduct.backImageUrl
      ? getImageUrl(selectedProduct.backImageUrl)
      : undefined;

    const buildSource = async () => {
      setPreparingGarment(true);
      try {
        const request = {
          modelType: selectedProduct.model3dType,
          primaryColor: selectedProduct.primaryColor,
          secondaryColor: selectedProduct.secondaryColor,
          frontImageUrl: frontUrl,
          backImageUrl: backUrl,
          modelGlbUrl: selectedProduct.modelGlbUrl
            ? getImageUrl(selectedProduct.modelGlbUrl)
            : undefined,
        };
        if (sourceMode === 'photo' && frontUrl) {
          // A piece photographed on someone is cut out of the photo, never pasted with the person
          const worn = await wornTopFor(request);
          const cutout = worn ? null : await prepareProductPhotoCutout(frontUrl, bgRemoveStrength);
          const source = worn ?? (cutout && { canvas: cutout, parts: [] });
          if (source) {
            if (active) setGarment(source);
            return;
          }
        }

        const snapshot = await render3DGarmentSnapshot({
          ...request,
          yawRad: anchors?.yawRad ?? 0,
          tiltRad: 0.04,
        });
        if (active) setGarment(snapshot);
      } finally {
        if (active) setPreparingGarment(false);
      }
    };

    void buildSource();
    return () => {
      active = false;
    };
  }, [
    selectedProduct,
    sourceMode,
    bgRemoveStrength,
    anchors?.yawRad,
  ]);

  // Fits the piece to the detected body, so nobody has to tune anything by hand
  const fit = useMemo(
    () =>
      personImg && analysis && garment
        ? findBestFit(personImg, analysis, garment, selectedProduct.model3dType)
        : null,
    [personImg, analysis, garment, selectedProduct.model3dType]
  );

  // Composite fitted garment onto person photo canvas whenever parameters change
  useEffect(() => {
    const canvas = outCanvasRef.current;
    if (!canvas || !personImg || !analysis || !anchors || !garment || !fit) return;

    // Cap working canvas resolution for crisp 60fps interactive pin dragging
    const maxDim = 960;
    const ratio = Math.min(1, maxDim / Math.max(analysis.width, analysis.height));
    const w = Math.max(1, Math.round(analysis.width * ratio));
    const h = Math.max(1, Math.round(analysis.height * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    const opts: TryOnFitOptions = {
      sourceMode,
      ...fit,
      bgRemoveStrength,
      opacity: 0.98,
    };

    compositeGarmentOnPerson({
      outCanvas: canvas,
      personImg,
      analysis,
      anchors,
      garment,
      modelType: selectedProduct.model3dType,
      options: opts,
    });
  }, [
    personImg,
    analysis,
    anchors,
    garment,
    selectedProduct.model3dType,
    sourceMode,
    fit,
    bgRemoveStrength,
  ]);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment' = facingMode) => {
      setCameraError('');
      stopCamera();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Seu navegador não liberou acesso à câmera aqui. Você pode enviar uma foto da galeria abaixo.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: mode,
            width: { ideal: 1280 },
            height: { ideal: 1600 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraActive(true);
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play().catch(() => {});
          }
        });
      } catch {
        setCameraError(
          'Permissão de câmera negada ou indisponível. Envie uma foto da galeria para aplicar a peça.'
        );
      }
    },
    [facingMode, stopCamera]
  );

  const capturePhotoFromVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    void processLoadedPhoto(dataUrl);
  }, [facingMode, stopCamera, processLoadedPhoto]);

  const triggerTimedShot = () => {
    if (!cameraActive) return;
    setCountdown(3);
  };

  useEffect(() => {
    if (countdown === null) return;
    const timer = setTimeout(() => {
      if (countdown <= 1) {
        setCountdown(null);
        capturePhotoFromVideo();
      } else {
        setCountdown((c) => (c !== null ? c - 1 : null));
      }
    }, 850);
    return () => clearTimeout(timer);
  }, [countdown, capturePhotoFromVideo]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    setCameraError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void processLoadedPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleResetPins = () => {
    if (analysis) setAnchors(analysis.anchors);
  };

  const handlePinPointerDown = (key: AnchorPinKey, e: React.PointerEvent) => {
    e.stopPropagation();
    draggingPinRef.current = key;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePinPointerMove = (e: React.PointerEvent) => {
    const key = draggingPinRef.current;
    const canvas = outCanvasRef.current;
    if (!key || !canvas || !anchors) return;

    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(
      0.02,
      Math.min(0.98, (e.clientY - rect.top) / rect.height - (fit?.verticalOffset ?? 0))
    );

    const existing = anchors[key] as NormPoint;
    setAnchors({
      ...anchors,
      [key]: { ...existing, x: nx, y: ny },
    });
  };

  const handlePinPointerUp = (e: React.PointerEvent) => {
    if (!draggingPinRef.current) return;
    draggingPinRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleExportLook = () => {
    const fittedCanvas = outCanvasRef.current;
    if (!fittedCanvas) return;
    setExporting(true);

    try {
      const outW = fittedCanvas.width;
      const outH = fittedCanvas.height + 84;
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(fittedCanvas, 0, 0);

      // Streetwear editorial footer stamp
      ctx.fillStyle = '#09080A';
      ctx.fillRect(0, fittedCanvas.height, outW, 84);
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, fittedCanvas.height, 8, 84);

      ctx.fillStyle = '#F2ECE2';
      ctx.font = '800 24px sans-serif';
      ctx.fillText(selectedProduct.name.toUpperCase().slice(0, 38), 26, fittedCanvas.height + 38);

      ctx.fillStyle = '#B4ACA0';
      ctx.font = '600 15px monospace';
      ctx.fillText('UNDERGROUND 027 // PROVADOR VIRTUAL APLICADO', 26, fittedCanvas.height + 64);

      const link = document.createElement('a');
      link.download = `underground-027-${selectedProduct.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}.png`;
      link.href = exportCanvas.toDataURL('image/png');
      link.click();
    } finally {
      setExporting(false);
    }
  };

  const sizes = (selectedProduct.sizes || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (sizes.length === 0) sizes.push('Único');
  const chosenSize = sizes.length === 1 ? sizes[0] : sizes.includes(size) ? size : '';
  const dressed = !!photoUrl && !analyzing && !preparingGarment && !!garment;
  const needsPins = !!analysis && !analysis.anchors.detectedPose;

  const frontImage = getImageUrl(selectedProduct.imageUrl);
  const backImage = selectedProduct.backImageUrl
    ? getImageUrl(selectedProduct.backImageUrl)
    : undefined;
  const visiblePins = getVisiblePinsForModel(selectedProduct.model3dType);

  return (
    <div
      className={styles.overlay}
      data-closing={!open}
      data-lenis-prevent
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tryon-title"
      >
        <header className={styles.header}>
          <div className={styles.titleBlock}>
            <span className={styles.eyebrow}>
              <SparklesIcon size={14} />
              <span>PROVADOR VIRTUAL // ENCAIXE NO CORPO</span>
            </span>
            <h2 id="tryon-title" className={styles.title}>
              Aplicar peça na sua foto
            </h2>
          </div>

          <button
            type="button"
            className={styles.closeBtn}
            data-dialog-close
            onClick={onClose}
            aria-label="Fechar provador virtual"
          >
            <XIcon size={20} />
          </button>
        </header>

        <div className={styles.workspace}>
          {/* Left: Camera / Body-Fitted Result Canvas */}
          <div className={styles.stageCol}>
            <div ref={stageRef} className={styles.stage}>
              {cameraActive ? (
                <div className={styles.cameraWrap}>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`${styles.videoFeed} ${
                      facingMode === 'user' ? styles.videoMirrored : ''
                    }`}
                  />
                  <div className={styles.silhouetteGuide} aria-hidden="true">
                    <span className={styles.guideLabel}>ENQUADRE OMBROS E TRONCO</span>
                  </div>

                  {countdown !== null && (
                    <div className={styles.countdownOverlay} aria-live="polite">
                      <span>{countdown}</span>
                    </div>
                  )}

                  <div className={styles.cameraToolbar}>
                    <button
                      type="button"
                      className={styles.camSecondaryBtn}
                      onClick={() => {
                        const next = facingMode === 'user' ? 'environment' : 'user';
                        setFacingMode(next);
                        void startCamera(next);
                      }}
                    >
                      <RefreshIcon size={15} />
                      <span>Virar Câmera</span>
                    </button>
                    <button
                      type="button"
                      className={styles.shutterBtn}
                      onClick={capturePhotoFromVideo}
                    >
                      <CameraIcon size={18} />
                      <span>Tirar Foto Agora</span>
                    </button>
                    <button
                      type="button"
                      className={styles.camSecondaryBtn}
                      onClick={triggerTimedShot}
                    >
                      <span>Timer 3s</span>
                    </button>
                  </div>
                </div>
              ) : photoUrl ? (
                <div className={styles.fittedCanvasWrap}>
                  <div className={styles.fittedFrame}>
                    {/* Before (original photo) underneath for split comparison */}
                    <img
                      src={photoUrl}
                      alt="Foto original"
                      className={styles.fittedPhotoBase}
                    />

                    {/* After: wipes in over the original photo by itself once the piece is ready */}
                    <div
                      className={styles.fittedCanvasClip}
                      data-dressed={dressed}
                      data-before={showBefore}
                    >
                      <canvas
                        ref={outCanvasRef}
                        className={styles.fittedCanvas}
                        aria-label="Resultado da peça aplicada na sua foto"
                      />
                    </div>

                    {/* Draggable Body Pins for tailor fine-tuning */}
                    {showPins && needsPins && anchors && (
                      <div
                        className={styles.pinsOverlay}
                        onPointerMove={handlePinPointerMove}
                        onPointerUp={handlePinPointerUp}
                        onPointerCancel={handlePinPointerUp}
                      >
                        {visiblePins.map((pin) => {
                          const pt = anchors[pin.key] as NormPoint;
                          return (
                            <button
                              key={pin.key}
                              type="button"
                              className={styles.anchorPin}
                              style={{
                                left: `${pt.x * 100}%`,
                                top: `${(pt.y + (fit?.verticalOffset ?? 0)) * 100}%`,
                              }}
                              onPointerDown={(e) => handlePinPointerDown(pin.key, e)}
                              title={`Arraste para ajustar ${pin.label}`}
                            >
                              <span className={styles.anchorDot} />
                              <span className={styles.anchorTag}>{pin.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {(analyzing || preparingGarment) && (
                    <div className={styles.statusOverlay} aria-live="polite">
                      <span className={styles.statusSpinner} />
                      <span>
                        {analyzing
                          ? 'Mapeando ombros, pescoço e silhueta...'
                          : 'Aplicando tecido e luz da foto...'}
                      </span>
                    </div>
                  )}

                  {!analyzing && !preparingGarment && !garment && (
                    <div className={styles.statusOverlay} role="status">
                      <span>
                        Esta peça ainda não tem uma foto que dê para vestir. Escolha outra peça abaixo.
                      </span>
                    </div>
                  )}

                  {dressed && !needsPins && (
                    <button
                      type="button"
                      className={styles.beforeBtn}
                      aria-pressed={showBefore}
                      onClick={() => setShowBefore((b) => !b)}
                    >
                      {showBefore ? 'Ver com a peça' : 'Ver antes'}
                    </button>
                  )}
                </div>
              ) : (
                <div className={styles.emptyStage}>
                  <div className={styles.emptyPreview3D}>
                    <Product3DViewer
                      mode="overlay"
                      interactive={true}
                      showControls={false}
                      autoRotate={true}
                      lightingMood="studio"
                      modelType={selectedProduct.model3dType}
                      primaryColor={selectedProduct.primaryColor}
                      secondaryColor={selectedProduct.secondaryColor}
                      frontImageUrl={frontImage}
                      backImageUrl={backImage}
                      modelGlbUrl={
                        selectedProduct.modelGlbUrl
                          ? getImageUrl(selectedProduct.modelGlbUrl)
                          : undefined
                      }
                      title={selectedProduct.name}
                      accentColor={accentColor}
                    />
                  </div>

                  <div className={styles.emptyPrompt}>
                    <p className={styles.emptyLead}>
                      Tire ou envie uma foto sua de frente. A loja mapeia seus ombros, pescoço e braços automaticamente para vestir a peça direto no seu corpo.
                    </p>
                    <div className={styles.sourceButtons}>
                      <button
                        type="button"
                        className="btn btn--accent"
                        onClick={() => void startCamera('user')}
                      >
                        <CameraIcon size={17} />
                        <span>Abrir Câmera e Tirar Foto</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn--outline"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <UploadIcon size={17} />
                        <span>Enviar Foto da Galeria</span>
                      </button>
                    </div>
                    {cameraError && (
                      <p className={styles.camError} role="alert">
                        {cameraError}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className={styles.hiddenFileInput}
                onChange={handleFileUpload}
              />
            </div>

            {products.length > 1 && (
              <div className={styles.productStrip} aria-label="Trocar peça no provador">
                {products.map((item) => {
                  const isActive = item.id === selectedProduct.id;
                  const thumb = getImageUrl(item.imageUrl);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`${styles.stripCard} ${isActive ? styles.stripCardActive : ''}`}
                      onClick={() => setSelectedProduct(item)}
                    >
                      {thumb ? (
                        <img src={thumb} alt="" className={styles.stripThumb} />
                      ) : (
                        <span
                          className={styles.stripSwatch}
                          style={{ backgroundColor: item.primaryColor }}
                        />
                      )}
                      <span className={styles.stripName}>{item.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Body-Fit & Realism Controls */}
          <aside className={styles.controlsCol}>
            <div className={styles.selectedInfo}>
              <span className={styles.selectedTag}>
                {selectedProduct.badge || selectedProduct.category.toUpperCase()}
              </span>
              <h3 className={styles.selectedName}>{selectedProduct.name}</h3>
              <p className={styles.selectedPrice}>
                R$ {selectedProduct.price.toFixed(2).replace('.', ',')}
              </p>
            </div>

            <div className={styles.photoActionRow}>
              <button
                type="button"
                className={styles.smallActionBtn}
                onClick={() => void startCamera('user')}
              >
                <CameraIcon size={15} />
                <span>{photoUrl ? 'Nova Foto' : 'Câmera'}</span>
              </button>
              <button
                type="button"
                className={styles.smallActionBtn}
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon size={15} />
                <span>Subir Foto</span>
              </button>
            </div>

            {frontImage && (
              <div className={styles.moodRow}>
                <span className={styles.moodLabel}>Origem na Foto</span>
                <div className={styles.moodPills}>
                  <button
                    type="button"
                    className={`${styles.moodBtn} ${
                      sourceMode === '3d' ? styles.moodBtnActive : ''
                    }`}
                    onClick={() => setSourceMode('3d')}
                  >
                    Modelagem
                  </button>
                  <button
                    type="button"
                    className={`${styles.moodBtn} ${
                      sourceMode === 'photo' ? styles.moodBtnActive : ''
                    }`}
                    onClick={() => setSourceMode('photo')}
                  >
                    Foto Direta
                  </button>
                </div>
              </div>
            )}

            {dressed && !needsPins && (
              <p className={styles.fitNote} role="status">
                <SparklesIcon size={16} />
                <span>Caimento, gola, comprimento e luz ajustados sozinhos para a sua foto.</span>
              </p>
            )}

            {sourceMode === 'photo' && frontImage && (
              <div className={styles.sliderRow}>
                <label htmlFor="tryon-bg-cut">
                  <span>Recorte de Fundo da Peça</span>
                  <strong>{Math.round(bgRemoveStrength * 100)}%</strong>
                </label>
                <input
                  id="tryon-bg-cut"
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={bgRemoveStrength}
                  onChange={(e) => setBgRemoveStrength(parseFloat(e.target.value))}
                />
              </div>
            )}

            {needsPins && (
              <>
                <p className={styles.fitNote} role="status">
                  <span>
                    Não achamos seu corpo nesta foto. Tente outra de frente e com boa luz, ou acerte os
                    pontos na mão.
                  </span>
                </p>
                <div className={styles.photoActionRow}>
                  <button
                    type="button"
                    className={`${styles.smallActionBtn} ${showPins ? styles.smallActionBtnActive : ''}`}
                    onClick={() => setShowPins((p) => !p)}
                  >
                    <span>{showPins ? 'Ocultar Pontos' : 'Ajustar Pontos'}</span>
                  </button>
                  <button type="button" className={styles.smallActionBtn} onClick={handleResetPins}>
                    <RefreshIcon size={14} />
                    <span>Recomeçar</span>
                  </button>
                </div>
              </>
            )}

            {selectedProduct.inStock && (
              <div className={styles.sizeBlock} role="group" aria-label="Tamanho">
                <span className={styles.moodLabel}>Seu tamanho</span>
                <div className={styles.sizeRow}>
                  {sizes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={styles.sizeBtn}
                      aria-pressed={chosenSize === s}
                      onClick={() => setSize(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.ctaStack}>
              <button
                type="button"
                className="btn btn--accent"
                disabled={!dressed || exporting}
                onClick={handleExportLook}
              >
                <DownloadIcon size={16} />
                <span>{exporting ? 'Gerando Imagem...' : 'Baixar Foto do Look (PNG)'}</span>
              </button>

              <button
                type="button"
                className={styles.orderBtn}
                disabled={!selectedProduct.inStock || !chosenSize}
                onClick={() => onAddToBag(selectedProduct, chosenSize)}
              >
                <ShoppingBagIcon size={16} />
                <span>
                  {!selectedProduct.inStock
                    ? 'Peça esgotada'
                    : chosenSize
                      ? 'Pedir essa peça'
                      : 'Escolha o tamanho'}
                </span>
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

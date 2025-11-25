'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';

type ChecklistItem = {
  id: string;
  label: string;
};

type ExigenceConfig = {
  id: string;
  name: string;
  description?: string;
  piecesPerSample: number;
  minSamples: number;
  checklist: ChecklistItem[];
};

type OrderRecord = {
  orderNumber: string;
  tapisCode: string;
  exigenceId: string | null;
  pieces: number;
  product: string;
  customer: string;
};

type SampleChecklistStatus = 'pending' | 'pass' | 'fail';

type SampleRecord = {
  id: string;
  scannedAt: string;
  checklist: {
    itemId: string;
    status: SampleChecklistStatus;
    notes?: string;
  }[];
};

type OperationRecord = {
  id: string;
  orderNumber: string;
  tapisCode: string;
  exigenceId: string;
  expectedSamples: number;
  startedAt: string;
  completedAt?: string;
  status: 'in-progress' | 'completed';
  samples: SampleRecord[];
};

const defaultExigences: ExigenceConfig[] = [
  {
    id: 'ex-colorfast',
    name: 'Color Fastness Validation',
    description:
      'Checklist used for validating dye consistency and resistance for dyed tapis orders.',
    piecesPerSample: 25,
    minSamples: 2,
    checklist: [
      { id: 'ex-colorfast-item-1', label: 'Visual inspection for color deviations' },
      { id: 'ex-colorfast-item-2', label: 'Rub test on both edges' },
      { id: 'ex-colorfast-item-3', label: 'Verify humidity tolerance label' }
    ]
  },
  {
    id: 'ex-tearstrength',
    name: 'Tear Strength Protocol',
    description:
      'Applies to high-tension tapis orders to ensure compliance with tensile requirements.',
    piecesPerSample: 40,
    minSamples: 1,
    checklist: [
      { id: 'ex-tearstrength-item-1', label: 'Check warp stretch within tolerance' },
      { id: 'ex-tearstrength-item-2', label: 'Inspect stitching reinforcement' },
      { id: 'ex-tearstrength-item-3', label: 'Confirm QA seal present' }
    ]
  }
];

const defaultOrders: OrderRecord[] = [
  {
    orderNumber: 'ORD-202401',
    tapisCode: 'TAP-90001',
    exigenceId: 'ex-colorfast',
    pieces: 120,
    product: 'Tapis Couloir Bleu Marine',
    customer: 'Maison Durand'
  },
  {
    orderNumber: 'ORD-202402',
    tapisCode: 'TAP-90002',
    exigenceId: 'ex-tearstrength',
    pieces: 65,
    product: 'Tapis Haute Résilience 12mm',
    customer: 'Groupe Atlas'
  },
  {
    orderNumber: 'ORD-202403',
    tapisCode: 'TAP-90003',
    exigenceId: null,
    pieces: 42,
    product: 'Tapis Antidérapant Gris',
    customer: 'Atelier Lenoir'
  }
];

const usePersistentState = <T,>(key: string, defaultValue: T) => {
  const [state, setState] = useState<T>(defaultValue);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      const stored = window.localStorage.getItem(key);
      if (stored) {
        setState(JSON.parse(stored) as T);
      }
    } catch {
      setState(defaultValue);
    } finally {
      setHydrated(true);
    }
  }, [defaultValue, key]);

  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') {
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(state));
  }, [hydrated, key, state]);

  return [state, setState, hydrated] as const;
};

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short'
  });

const computeExpectedSamples = (pieces: number, config: ExigenceConfig) => {
  const base = Math.ceil(pieces / Math.max(config.piecesPerSample, 1));
  return Math.max(config.minSamples, base);
};

const createSampleFromTemplate = (
  sampleId: string,
  template: ChecklistItem[]
): SampleRecord => ({
  id: sampleId,
  scannedAt: new Date().toISOString(),
  checklist: template.map((item) => ({
    itemId: item.id,
    status: 'pending'
  }))
});

const statusLabel: Record<SampleChecklistStatus, string> = {
  pending: 'En attente',
  pass: 'Conforme',
  fail: 'Non conforme'
};

export default function Page() {
  const [exigences, setExigences] = usePersistentState<ExigenceConfig[]>(
    'quality:exigences',
    defaultExigences
  );
  const [orders, setOrders] = usePersistentState<OrderRecord[]>(
    'quality:orders',
    defaultOrders
  );
  const [operations, setOperations] = usePersistentState<OperationRecord[]>(
    'quality:operations',
    []
  );

  const [tapisScan, setTapisScan] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [activeOperationId, setActiveOperationId] = useState<string | null>(null);

  const [sampleScan, setSampleScan] = useState('');
  const [sampleError, setSampleError] = useState<string | null>(null);

  const [newExigenceName, setNewExigenceName] = useState('');
  const [newExigenceDescription, setNewExigenceDescription] = useState('');
  const [newPiecesPerSample, setNewPiecesPerSample] = useState(25);
  const [newMinSamples, setNewMinSamples] = useState(1);
  const [newChecklistBulk, setNewChecklistBulk] = useState('');

  const activeOperation = useMemo(
    () => operations.find((operation) => operation.id === activeOperationId) ?? null,
    [operations, activeOperationId]
  );

  const activeOrder = useMemo(() => {
    if (!activeOperation) {
      return null;
    }
    return orders.find((order) => order.orderNumber === activeOperation.orderNumber) ?? null;
  }, [activeOperation, orders]);

  const activeExigence = useMemo(() => {
    if (!activeOperation) {
      return null;
    }
    return exigences.find((ex) => ex.id === activeOperation.exigenceId) ?? null;
  }, [activeOperation, exigences]);

  const handleCreateExigence = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newExigenceName.trim()) {
      return;
    }
    const id = `ex-${Date.now().toString(36)}`;
    const items = newChecklistBulk
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((label, index) => ({
        id: `${id}-item-${index}`,
        label
      }));
    const config: ExigenceConfig = {
      id,
      name: newExigenceName.trim(),
      description: newExigenceDescription.trim(),
      piecesPerSample: Math.max(1, newPiecesPerSample),
      minSamples: Math.max(1, newMinSamples),
      checklist: items
    };
    setExigences((prev) => [...prev, config]);
    setNewExigenceName('');
    setNewExigenceDescription('');
    setNewPiecesPerSample(25);
    setNewMinSamples(1);
    setNewChecklistBulk('');
  };

  const handleUpdateExigence = (
    exigenceId: string,
    patch: Partial<Pick<ExigenceConfig, 'piecesPerSample' | 'minSamples' | 'description'>>
  ) => {
    setExigences((prev) =>
      prev.map((item) =>
        item.id === exigenceId
          ? {
              ...item,
              ...patch
            }
          : item
      )
    );
  };

  const handleAddChecklistItem = (exigenceId: string, label: string) => {
    if (!label.trim()) {
      return;
    }
    const trimmed = label.trim();
    setExigences((prev) =>
      prev.map((ex) =>
        ex.id === exigenceId
          ? {
              ...ex,
              checklist: [
                ...ex.checklist,
                {
                  id: `${ex.id}-item-${Date.now().toString(36)}`,
                  label: trimmed
                }
              ]
            }
          : ex
      )
    );
  };

  const handleRemoveChecklistItem = (exigenceId: string, itemId: string) => {
    setExigences((prev) =>
      prev.map((ex) =>
        ex.id === exigenceId
          ? {
              ...ex,
              checklist: ex.checklist.filter((item) => item.id !== itemId)
            }
          : ex
      )
    );
  };

  const handleAssignOrderExigence = (orderNumber: string, exigenceId: string | null) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.orderNumber === orderNumber
          ? {
              ...order,
              exigenceId
            }
          : order
      )
    );
  };

  const handleUpdateOrderPieces = (orderNumber: string, pieces: number) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.orderNumber === orderNumber
          ? {
              ...order,
              pieces
            }
          : order
      )
    );
  };

  const ensureOperationCompleteness = (
    operation: OperationRecord,
    config: ExigenceConfig
  ): OperationRecord => {
    const hasPending = operation.samples.some((sample) =>
      sample.checklist.some((item) => item.status === 'pending')
    );
    const hasExpectedSamples = operation.samples.length >= operation.expectedSamples;
    const status: OperationRecord['status'] =
      hasExpectedSamples && !hasPending ? 'completed' : 'in-progress';

    return {
      ...operation,
      status,
      completedAt:
        status === 'completed' && !operation.completedAt
          ? new Date().toISOString()
          : status === 'in-progress'
          ? undefined
          : operation.completedAt
    };
  };

  const handleScanTapis = () => {
    const reference = tapisScan.trim();
    if (!reference) {
      return;
    }
    setTapisScan('');
    const normalized = reference.toLowerCase();
    const order =
      orders.find(
        (item) =>
          item.tapisCode.toLowerCase() === normalized || item.orderNumber.toLowerCase() === normalized
      ) ?? null;
    if (!order) {
      setScanError('Référence inconnue : aucun tapis ni commande correspondante.');
      setActiveOperationId(null);
      return;
    }
    if (!order.exigenceId) {
      setScanError(
        "Cette commande n'a pas encore de checklist configurée. Veuillez assigner une exigence."
      );
      setActiveOperationId(null);
      return;
    }
    const config = exigences.find((item) => item.id === order.exigenceId);
    if (!config) {
      setScanError('La configuration liée à cette exigence est introuvable.');
      setActiveOperationId(null);
      return;
    }
    const expectedSamples = computeExpectedSamples(order.pieces, config);
    let operationId: string | null = null;
    setOperations((prev) => {
      const existing = prev.find(
        (operation) => operation.orderNumber === order.orderNumber && operation.status === 'in-progress'
      );
      if (existing) {
        operationId = existing.id;
        return prev.map((operation) =>
          operation.id === existing.id
            ? {
                ...operation,
                expectedSamples
              }
            : operation
        );
      }
      const id = `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      operationId = id;
      const created: OperationRecord = {
        id,
        orderNumber: order.orderNumber,
        tapisCode: order.tapisCode,
        exigenceId: order.exigenceId!,
        expectedSamples,
        startedAt: new Date().toISOString(),
        status: 'in-progress',
        samples: []
      };
      return [created, ...prev];
    });
    setScanError(null);
    if (operationId) {
      setActiveOperationId(operationId);
    }
  };

  const handleScanSample = () => {
    if (!activeOperation || !activeExigence) {
      return;
    }
    const code = sampleScan.trim();
    if (!code) {
      return;
    }
    setSampleScan('');
    const normalized = code.toUpperCase();
    if (activeOperation.samples.length >= activeOperation.expectedSamples) {
      setSampleError(
        `Nombre d'échantillons atteint (${activeOperation.expectedSamples}). Clôturez ou réinitialisez pour en ajouter.`
      );
      return;
    }
    if (activeOperation.samples.some((sample) => sample.id === normalized)) {
      setSampleError(`L'échantillon ${normalized} a déjà été scanné pour cette opération.`);
      return;
    }
    setSampleError(null);
    const newSample = createSampleFromTemplate(normalized, activeExigence.checklist);
    setOperations((prev) =>
      prev.map((operation) => {
        if (operation.id !== activeOperation.id) {
          return operation;
        }
        const updated = {
          ...operation,
          samples: [...operation.samples, newSample]
        };
        return ensureOperationCompleteness(updated, activeExigence);
      })
    );
  };

  const handleUpdateChecklistStatus = (
    operationId: string,
    sampleId: string,
    itemId: string,
    status: SampleChecklistStatus
  ) => {
    setOperations((prev) =>
      prev.map((operation) => {
        if (operation.id !== operationId) {
          return operation;
        }
        const updatedSamples = operation.samples.map((sample) => {
          if (sample.id !== sampleId) {
            return sample;
          }
          return {
            ...sample,
            checklist: sample.checklist.map((check) =>
              check.itemId === itemId
                ? {
                    ...check,
                    status
                  }
                : check
            )
          };
        });
        const updated = {
          ...operation,
          samples: updatedSamples
        };
        const config =
          exigences.find((ex) => ex.id === operation.exigenceId) ??
          defaultExigences[0];
        return ensureOperationCompleteness(updated, config);
      })
    );
  };

  const handleResetOperation = (operationId: string) => {
    setOperations((prev) =>
      prev.map((operation) =>
        operation.id === operationId
          ? {
              ...operation,
              samples: [],
              status: 'in-progress',
              completedAt: undefined
            }
          : operation
      )
    );
    setSampleError(null);
  };

  const lastOperations = useMemo(() => {
    return [...operations]
      .sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      )
      .slice(0, 10);
  }, [operations]);

  const renderActiveOperation = () => {
    if (!activeOperation || !activeOrder || !activeExigence) {
      return (
        <div className="card">
          <h3>Aucune opération en cours</h3>
          <p className="subtle">
            Scannez un tapis avec une exigence configurée pour démarrer un contrôle qualité.
          </p>
        </div>
      );
    }
    const remaining = Math.max(activeOperation.expectedSamples - activeOperation.samples.length, 0);
    return (
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3>Opération pour commande {activeOperation.orderNumber}</h3>
            <p className="subtle">
              Produit : {activeOrder.product} — Client : {activeOrder.customer}
            </p>
            <div style={{ display: 'flex', gap: '12px', marginTop: '12px', flexWrap: 'wrap' }}>
              <span className={`status-pill ${activeOperation.status === 'completed' ? 'completed' : 'pending'}`}>
                {activeOperation.status === 'completed' ? 'Clôturée' : 'En cours'}
              </span>
              <span className="status-pill completed">
                {activeOperation.samples.length}/{activeOperation.expectedSamples} échantillons
              </span>
              <span className="status-pill pending">{activeOrder.pieces} pièces</span>
            </div>
          </div>
          <div>
            <span className="badge info">Exigence : {activeExigence.name}</span>
          </div>
        </div>

        <div className="divider" />

        <div className="inline-form">
          <div className="field" style={{ flexGrow: 1 }}>
            <label className="label" htmlFor="sampleScan">
              Scanner un échantillon ({remaining} restants)
            </label>
            <input
              id="sampleScan"
              className="text-input"
              placeholder="Code échantillon / identifiant"
              value={sampleScan}
              onChange={(event) => setSampleScan(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleScanSample();
                }
              }}
              disabled={activeOperation.status === 'completed'}
            />
            <p className="help">
              Chaque scan génère la checklist définie pour l&apos;exigence afin de tracer les contrôles effectués.
            </p>
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={handleScanSample}
            disabled={activeOperation.status === 'completed'}
          >
            Ajouter
          </button>
          <button
            className="ghost-button"
            type="button"
            onClick={() => handleResetOperation(activeOperation.id)}
          >
            Réinitialiser l&apos;opération
          </button>
        </div>
        {sampleError && (
          <p className="help" style={{ color: '#b91c1c', fontWeight: 600 }}>
            {sampleError}
          </p>
        )}

        <ul className="list">
          {activeOperation.samples.map((sample) => (
            <li key={sample.id} className="list-item">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>Échantillon {sample.id}</strong>
                  <div className="subtle">Scanné le {formatDateTime(sample.scannedAt)}</div>
                </div>
                <span
                  className={`status-pill ${
                    sample.checklist.every((item) => item.status === 'pass')
                      ? 'passed'
                      : sample.checklist.some((item) => item.status === 'fail')
                      ? 'failed'
                      : 'pending'
                  }`}
                >
                  {sample.checklist.every((item) => item.status === 'pass')
                    ? 'Conforme'
                    : sample.checklist.some((item) => item.status === 'fail')
                    ? 'Non conforme'
                    : 'En attente'}
                </span>
              </div>
              <div className="grid">
                {sample.checklist.map((entry) => {
                  const item = activeExigence.checklist.find((check) => check.id === entry.itemId);
                  if (!item) {
                    return null;
                  }
                  return (
                    <div key={entry.itemId} className="card" style={{ background: '#fff' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{item.label}</span>
                        <span
                          className={`status-pill ${
                            entry.status === 'pending'
                              ? 'pending'
                              : entry.status === 'pass'
                              ? 'passed'
                              : 'failed'
                          }`}
                        >
                          {statusLabel[entry.status]}
                        </span>
                      </div>
                      <div className="pill-group" style={{ marginTop: '12px' }}>
                        <button
                          type="button"
                          className={entry.status === 'pass' ? 'active pass' : ''}
                          onClick={() =>
                            handleUpdateChecklistStatus(activeOperation.id, sample.id, entry.itemId, 'pass')
                          }
                        >
                          Conforme
                        </button>
                        <button
                          type="button"
                          className={entry.status === 'fail' ? 'active fail' : ''}
                          onClick={() =>
                            handleUpdateChecklistStatus(activeOperation.id, sample.id, entry.itemId, 'fail')
                          }
                        >
                          Non conforme
                        </button>
                        <button
                          type="button"
                          className={entry.status === 'pending' ? 'active' : ''}
                          onClick={() =>
                            handleUpdateChecklistStatus(activeOperation.id, sample.id, entry.itemId, 'pending')
                          }
                        >
                          À traiter
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <main className="page">
      <header>
        <h1>Contrôle qualité — Checklists agentiques</h1>
        <p>
          Configurez les exigences par type de commande, calculez les échantillons à prélever et
          suivez en temps réel la progression des contrôles réalisés par les opérateurs.
        </p>
      </header>

      <section className="section">
        <h2>Configuration des exigences</h2>
        <p>
          Les managers définissent ici les checklists de contrôle associées à chaque exigence.
          Les règles de prélèvement calculent automatiquement le nombre d&apos;échantillons à vérifier.
        </p>
        <div className="card">
          <form onSubmit={handleCreateExigence} className="grid two">
            <div>
              <label className="label" htmlFor="exigenceName">
                Nom de l&apos;exigence
              </label>
              <input
                id="exigenceName"
                className="text-input"
                placeholder="Ex : Contrôle finition cuir"
                value={newExigenceName}
                onChange={(event) => setNewExigenceName(event.target.value)}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="exigenceDescription">
                Description (optionnelle)
              </label>
              <textarea
                id="exigenceDescription"
                className="textarea-input"
                placeholder="Détaillez le contexte de déclenchement ou les points spécifiques à surveiller."
                value={newExigenceDescription}
                onChange={(event) => setNewExigenceDescription(event.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="piecesPerSample">
                Pièces par échantillon
              </label>
              <input
                id="piecesPerSample"
                type="number"
                min={1}
                className="number-input"
                value={newPiecesPerSample}
                onChange={(event) => setNewPiecesPerSample(Number(event.target.value))}
              />
              <p className="help">
                Exemple : 25 signifie qu&apos;un échantillon doit être prélevé pour chaque tranche de 25 pièces.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="minSamples">
                Nombre minimum d&apos;échantillons
              </label>
              <input
                id="minSamples"
                type="number"
                min={1}
                className="number-input"
                value={newMinSamples}
                onChange={(event) => setNewMinSamples(Number(event.target.value))}
              />
              <p className="help">
                Garantit un nombre minimal de prélèvements même pour les petites commandes.
              </p>
            </div>
            <div className="grid" style={{ gridColumn: '1 / -1' }}>
              <label className="label" htmlFor="checklistBulk">
                Checklist (une ligne par étape)
              </label>
              <textarea
                id="checklistBulk"
                className="textarea-input"
                placeholder={'Ex :\nVérifier la teinte\nConfirmer les dimensions\nInspecter les bords'}
                value={newChecklistBulk}
                onChange={(event) => setNewChecklistBulk(event.target.value)}
              />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
              <button className="primary-button" type="submit">
                Enregistrer l&apos;exigence
              </button>
            </div>
          </form>
        </div>

        <div className="grid">
          {exigences.map((exigence) => (
            <div key={exigence.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3>{exigence.name}</h3>
                  {exigence.description && <p className="subtle">{exigence.description}</p>}
                </div>
                <span className="badge info">
                  {exigence.checklist.length} point{exigence.checklist.length > 1 ? 's' : ''} de contrôle
                </span>
              </div>
              <div className="grid two" style={{ marginTop: '16px' }}>
                <div>
                  <label className="label">Pièces par échantillon</label>
                  <input
                    type="number"
                    min={1}
                    className="number-input"
                    value={exigence.piecesPerSample}
                    onChange={(event) =>
                      handleUpdateExigence(exigence.id, {
                        piecesPerSample: Math.max(1, Number(event.target.value))
                      })
                    }
                  />
                </div>
                <div>
                  <label className="label">Minimum d&apos;échantillons</label>
                  <input
                    type="number"
                    min={1}
                    className="number-input"
                    value={exigence.minSamples}
                    onChange={(event) =>
                      handleUpdateExigence(exigence.id, {
                        minSamples: Math.max(1, Number(event.target.value))
                      })
                    }
                  />
                </div>
              </div>
              <div style={{ marginTop: '18px' }}>
                <label className="label">Checklist associée</label>
                <ul className="list">
                  {exigence.checklist.map((item) => (
                    <li key={item.id} className="list-item" style={{ gap: '4px', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>{item.label}</span>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => handleRemoveChecklistItem(exigence.id, item.id)}
                      >
                        Retirer
                      </button>
                    </li>
                  ))}
                </ul>
                <AddChecklistItem
                  onSubmit={(label) => handleAddChecklistItem(exigence.id, label)}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2>Commandes &amp; correspondances</h2>
        <p>
          Associez chaque commande à l&apos;exigence pertinente. Les opérateurs retrouveront
          automatiquement la checklist lors du scan du tapis.
        </p>
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Commande</th>
                <th>Code tapis</th>
                <th>Produit</th>
                <th>Client</th>
                <th>Pièces</th>
                <th>Exigence</th>
                <th>Échantillons attendus</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const config = exigences.find((ex) => ex.id === order.exigenceId) ?? null;
                const expectedSamples = config ? computeExpectedSamples(order.pieces, config) : '-';
                return (
                  <tr key={order.orderNumber}>
                    <td>{order.orderNumber}</td>
                    <td>{order.tapisCode}</td>
                    <td>{order.product}</td>
                    <td>{order.customer}</td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        className="number-input"
                        style={{ maxWidth: '110px' }}
                        value={order.pieces}
                        onChange={(event) =>
                          handleUpdateOrderPieces(order.orderNumber, Math.max(1, Number(event.target.value)))
                        }
                      />
                    </td>
                    <td>
                      <select
                        className="select-input"
                        value={order.exigenceId ?? ''}
                        onChange={(event) =>
                          handleAssignOrderExigence(
                            order.orderNumber,
                            event.target.value ? event.target.value : null
                          )
                        }
                      >
                        <option value="">— Sélectionner —</option>
                        {exigences.map((exigence) => (
                          <option key={exigence.id} value={exigence.id}>
                            {exigence.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{typeof expectedSamples === 'number' ? expectedSamples : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2>Poste opérateur — Scan &amp; contrôle</h2>
        <p>
          Le scan du tapis récupère automatiquement la commande, calcule les prélèvements nécessaires
          et affiche la checklist associée pour chaque échantillon scanné.
        </p>
        <div className="card">
          <div className="inline-form">
            <div className="field" style={{ flexGrow: 1 }}>
              <label className="label" htmlFor="tapisScan">
                Scanner un tapis / numéro de commande
              </label>
              <input
                id="tapisScan"
                className="text-input"
                placeholder="Ex : TAP-90002"
                value={tapisScan}
                onChange={(event) => setTapisScan(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleScanTapis();
                  }
                }}
              />
            </div>
            <button className="primary-button" type="button" onClick={handleScanTapis}>
              Démarrer le contrôle
            </button>
          </div>
          {scanError && (
            <p className="help" style={{ color: '#b91c1c', fontWeight: 600 }}>
              {scanError}
            </p>
          )}
        </div>
        <div style={{ marginTop: '24px' }}>{renderActiveOperation()}</div>
      </section>

      <section className="section">
        <h2>Historique récent</h2>
        <p>Visualisez les dix dernières opérations de contrôle pour assurer la traçabilité.</p>
        <div className="grid">
          {lastOperations.length === 0 && (
            <div className="card">
              <p className="subtle">
                Aucune opération enregistrée pour le moment. Scannez un tapis pour créer une première trace.
              </p>
            </div>
          )}
          {lastOperations.map((operation) => {
            const order = orders.find((item) => item.orderNumber === operation.orderNumber);
            const exigence = exigences.find((item) => item.id === operation.exigenceId);
            return (
              <div key={operation.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>Commande {operation.orderNumber}</strong>
                    <div className="subtle">Tapis {operation.tapisCode}</div>
                  </div>
                  <span className={`status-pill ${operation.status === 'completed' ? 'completed' : 'pending'}`}>
                    {operation.status === 'completed' ? 'Clôturée' : 'En cours'}
                  </span>
                </div>
                {order && (
                  <div className="subtle" style={{ marginTop: '8px' }}>
                    {order.product} — {order.customer}
                  </div>
                )}
                <div style={{ marginTop: '12px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <span className="badge info">
                    {operation.samples.length}/{operation.expectedSamples} échantillons
                  </span>
                  {exigence && <span className="badge info">{exigence.name}</span>}
                </div>
                <div className="subtle" style={{ marginTop: '12px' }}>
                  Démarrée le {formatDateTime(operation.startedAt)}
                  {operation.completedAt && ` • Clôturée le ${formatDateTime(operation.completedAt)}`}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}

const AddChecklistItem = ({ onSubmit }: { onSubmit: (label: string) => void }) => {
  const [value, setValue] = useState('');
  return (
    <form
      className="inline-form"
      style={{ marginTop: '16px' }}
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) {
          onSubmit(value.trim());
          setValue('');
        }
      }}
    >
      <div className="field">
        <label className="label" htmlFor="newChecklistItem">
          Ajouter un point
        </label>
        <input
          id="newChecklistItem"
          className="text-input"
          placeholder="Ex : Vérifier le code-barres"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
      <button type="submit" className="ghost-button" style={{ alignSelf: 'flex-end' }}>
        Ajouter
      </button>
    </form>
  );
};

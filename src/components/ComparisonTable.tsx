import { MathText } from './MathText';

interface ComparisonTableProps {
  stem?: string | null;
  value1: string;
  value2: string;
  compact?: boolean;
}

/** Two-column Quantitative Comparison table giving Value 1 & Value 2 each their own slot. */
export function ComparisonTable({ stem, value1, value2, compact }: ComparisonTableProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 8 : 12 }}>
      {stem && stem.trim() && (
        <div style={{ fontSize: compact ? 14 : 16, lineHeight: 1.55 }}>
          <MathText text={stem} />
        </div>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid var(--border, rgba(148,163,184,0.35))',
          background: 'var(--surface-alt, rgba(148,163,184,0.06))',
        }}
      >
        <div
          style={{
            borderRight: '1px solid var(--border, rgba(148,163,184,0.35))',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              padding: compact ? '6px 10px' : '8px 14px',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              textAlign: 'center',
              background: 'var(--accent-soft, rgba(20,184,166,0.12))',
              borderBottom: '1px solid var(--border, rgba(148,163,184,0.35))',
              color: 'var(--accent, #0f766e)',
            }}
          >
            Value 1 (Quantity A)
          </div>
          <div
            style={{
              padding: compact ? '10px 12px' : '16px 14px',
              textAlign: 'center',
              fontSize: compact ? 14 : 16,
              lineHeight: 1.5,
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflowX: 'auto',
            }}
          >
            <MathText text={value1} />
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              padding: compact ? '6px 10px' : '8px 14px',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              textAlign: 'center',
              background: 'var(--accent-soft, rgba(20,184,166,0.12))',
              borderBottom: '1px solid var(--border, rgba(148,163,184,0.35))',
              color: 'var(--accent, #0f766e)',
            }}
          >
            Value 2 (Quantity B)
          </div>
          <div
            style={{
              padding: compact ? '10px 12px' : '16px 14px',
              textAlign: 'center',
              fontSize: compact ? 14 : 16,
              lineHeight: 1.5,
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflowX: 'auto',
            }}
          >
            <MathText text={value2} />
          </div>
        </div>
      </div>
    </div>
  );
}

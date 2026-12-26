import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText, FileCode, Check, X, Sparkles } from 'lucide-react';
import { executeExport, type ExportFormat, type ExportDataPayload } from '../utils/exportUtils';

export interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: ExportDataPayload | null;
  onSuccess?: (format: ExportFormat) => void;
  showToast?: (msg: string) => void;
}

export default function ExportModal({
  isOpen,
  onClose,
  data,
  onSuccess,
  showToast,
}: ExportModalProps) {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('excel');
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen || !data) return null;

  const { title, filename, headers, rows, pharmacyName } = data;

  const handleDownload = () => {
    setIsExporting(true);
    try {
      executeExport(selectedFormat, data);
      const ext = selectedFormat === 'excel' ? 'xlsx' : selectedFormat === 'pdf' ? 'pdf' : 'csv';
      const cleanName = filename.endsWith(`.${ext}`) ? filename : `${filename}.${ext}`;
      if (showToast) {
        showToast(`Successfully downloaded ${cleanName}`);
      }
      if (onSuccess) {
        onSuccess(selectedFormat);
      }
      onClose();
    } catch (err: any) {
      if (showToast) {
        showToast(`Export failed: ${err.message || 'Unknown error'}`);
      }
    } finally {
      setIsExporting(false);
    }
  };

  const formats: {
    id: ExportFormat;
    name: string;
    ext: string;
    icon: React.ElementType;
    badge: string;
    badgeColor: string;
    description: string;
  }[] = [
    {
      id: 'excel',
      name: 'Microsoft Excel',
      ext: '.xlsx',
      icon: FileSpreadsheet,
      badge: 'Recommended',
      badgeColor: '#10B981',
      description: 'Structured spreadsheet with auto-fitted columns. Ideal for Excel, Sheets, and data analysis.',
    },
    {
      id: 'pdf',
      name: 'PDF Document',
      ext: '.pdf',
      icon: FileText,
      badge: 'Print-Ready',
      badgeColor: '#F59E0B',
      description: 'Styled, branded document with pharmacy header and paginated tables. Ideal for audits & printing.',
    },
    {
      id: 'csv',
      name: 'CSV Spreadsheet',
      ext: '.csv',
      icon: FileCode,
      badge: 'Universal',
      badgeColor: '#3B82F6',
      description: 'Standard comma-delimited text file. Universal compatibility with all software systems.',
    },
  ];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(5px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="card animate-scale-up"
        style={{
          width: '100%',
          maxWidth: 540,
          backgroundColor: 'var(--surface)',
          borderRadius: 16,
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
          border: '1px solid var(--border)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'var(--bg-alt)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                backgroundColor: 'var(--primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
              }}
            >
              <Download size={19} />
            </div>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', margin: 0 }}>
                Export Options
              </h3>
              <p style={{ fontSize: 12, color: 'var(--text-3)', margin: '2px 0 0' }}>
                Select format to download {title}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="btn btn-ghost"
            style={{ padding: 6, borderRadius: 8 }}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Metadata preview banner */}
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: 'var(--bg-alt)',
              borderRadius: 10,
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 12,
            }}
          >
            <div>
              <span style={{ color: 'var(--text-3)', fontSize: 11, textTransform: 'uppercase', fontWeight: 700 }}>
                Target Dataset
              </span>
              <p style={{ margin: '2px 0 0', fontWeight: 700, color: 'var(--text)', fontSize: 13 }}>
                {title}
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span style={{ color: 'var(--text-3)', fontSize: 11, textTransform: 'uppercase', fontWeight: 700 }}>
                Total Records
              </span>
              <p style={{ margin: '2px 0 0', fontWeight: 800, color: 'var(--primary)', fontSize: 14 }}>
                {rows.length} {rows.length === 1 ? 'record' : 'records'}
              </p>
            </div>
          </div>

          <div>
            <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Select File Format
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {formats.map(fmt => {
                const IconComponent = fmt.icon;
                const isSelected = selectedFormat === fmt.id;
                return (
                  <div
                    key={fmt.id}
                    onClick={() => setSelectedFormat(fmt.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '13px 16px',
                      borderRadius: 12,
                      border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border)',
                      backgroundColor: isSelected ? 'var(--primary-light)' : 'var(--surface)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        backgroundColor: isSelected ? 'var(--primary)' : 'var(--bg-alt)',
                        color: isSelected ? '#FFFFFF' : 'var(--text-2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <IconComponent size={20} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)' }}>
                          {fmt.name}
                        </span>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '1px 7px',
                            borderRadius: 6,
                            backgroundColor: `${fmt.badgeColor}20`,
                            color: fmt.badgeColor,
                          }}
                        >
                          {fmt.ext}
                        </span>
                        {fmt.badge && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: fmt.badgeColor,
                              marginLeft: 'auto',
                            }}
                          >
                            {fmt.badge}
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 11.5, color: 'var(--text-3)', margin: '4px 0 0', lineHeight: 1.35 }}>
                        {fmt.description}
                      </p>
                    </div>
                    <div
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        border: isSelected ? '2px solid var(--primary)' : '2px solid var(--text-3)',
                        backgroundColor: isSelected ? 'var(--primary)' : 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {isSelected && <Check size={13} color="#FFFFFF" strokeWidth={3} />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid var(--border)',
            backgroundColor: 'var(--bg-alt)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
            Includes {headers.length} table columns
          </span>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isExporting}
              style={{ padding: '8px 16px', fontSize: 13 }}
            >
              Cancel
            </button>
            <button
              className="btn btn-primary"
              onClick={handleDownload}
              disabled={isExporting || rows.length === 0}
              style={{
                padding: '8px 20px',
                fontSize: 13,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <Download size={15} />
              {isExporting ? 'Generating...' : `Download ${selectedFormat.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


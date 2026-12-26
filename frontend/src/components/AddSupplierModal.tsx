import React, { useState } from 'react';
import { Truck, Plus, X, Building, Phone, Mail, MapPin, Award, FileText, CheckCircle2 } from 'lucide-react';
import { api, type SupplierItem } from '../services/api';

export interface AddSupplierModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSupplierAdded: (supplier: SupplierItem) => void;
  showToast?: (msg: string) => void;
}

export default function AddSupplierModal({
  isOpen,
  onClose,
  onSupplierAdded,
  showToast,
}: AddSupplierModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [rating, setRating] = useState<'Excellent' | 'Good' | 'Standard'>('Excellent');
  const [batches, setBatches] = useState<number>(0);
  const [purchases, setPurchases] = useState('₹ 0');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Supplier / Company Name is required');
      return;
    }

    if (!phone.trim() && !email.trim()) {
      setError('Please provide at least a Phone number or Email address');
      return;
    }

    setIsSubmitting(true);
    setError('');

    const newSupplierData: Partial<SupplierItem> & { name: string } = {
      name: cleanName,
      email: email.trim() || 'orders@pharma-distributor.in',
      phone: phone.trim() || '+91 80 4122 8890',
      rating,
      batches: Number(batches) || 0,
      purchases: purchases.trim() || '₹ 0',
      ...(contactPerson.trim() ? { contactPerson: contactPerson.trim() } : {}),
      ...(address.trim() ? { address: address.trim() } : {}),
      ...(gstNumber.trim() ? { gstNumber: gstNumber.trim() } : {}),
    };

    try {
      const saved = await api.addSupplier(newSupplierData);
      const supplierToAdd: SupplierItem = {
        ...newSupplierData,
        ...saved,
        id: saved.id || `supp_${Date.now()}`,
        name: cleanName,
        email: newSupplierData.email!,
        phone: newSupplierData.phone!,
        rating,
        batches: Number(batches) || 0,
        purchases: newSupplierData.purchases!,
      };
      onSupplierAdded(supplierToAdd);
      if (showToast) {
        showToast(`Supplier "${cleanName}" added successfully!`);
      }
      handleClose();
    } catch (err: any) {
      // Graceful offline fallback
      const fallbackSupplier: SupplierItem = {
        id: `supp_${Date.now()}`,
        name: cleanName,
        email: newSupplierData.email!,
        phone: newSupplierData.phone!,
        rating,
        batches: Number(batches) || 0,
        purchases: newSupplierData.purchases!,
      };
      onSupplierAdded(fallbackSupplier);
      if (showToast) {
        showToast(`Supplier "${cleanName}" saved to current workspace`);
      }
      handleClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setName('');
    setEmail('');
    setPhone('');
    setContactPerson('');
    setAddress('');
    setGstNumber('');
    setRating('Excellent');
    setBatches(0);
    setPurchases('₹ 0');
    setError('');
    setIsSubmitting(false);
    onClose();
  };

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
          maxWidth: 580,
          maxHeight: '92vh',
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
              <Truck size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', margin: 0 }}>
                Add New Supplier
              </h3>
              <p style={{ fontSize: 12, color: 'var(--text-3)', margin: '2px 0 0' }}>
                Register a medicine manufacturer or authorized distributor
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="btn btn-ghost"
            style={{ padding: 6, borderRadius: 8 }}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div
            style={{
              padding: 20,
              overflowY: 'auto',
              maxHeight: 'calc(92vh - 140px)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            {error && (
              <div
                style={{
                  padding: '10px 14px',
                  backgroundColor: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: 8,
                  color: '#EF4444',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            )}

            {/* Supplier Name */}
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                Supplier / Company Name <span style={{ color: '#EF4444' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. MedPlus Logistics & Labs Ltd."
                  value={name}
                  onChange={e => setName(e.target.value)}
                  required
                  style={{ width: '100%', paddingLeft: 36 }}
                />
                <Building size={16} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              </div>
            </div>

            {/* Contact Person & Phone */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  Contact Representative
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Ramesh Varma"
                  value={contactPerson}
                  onChange={e => setContactPerson(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  Phone Number <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="tel"
                    className="input"
                    placeholder="+91 98450 12345"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    required
                    style={{ width: '100%', paddingLeft: 36 }}
                  />
                  <Phone size={15} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                </div>
              </div>
            </div>

            {/* Email & Rating */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  Email Address <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="email"
                    className="input"
                    placeholder="orders@supplier.in"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    style={{ width: '100%', paddingLeft: 36 }}
                  />
                  <Mail size={15} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  Supplier Rating
                </label>
                <div style={{ position: 'relative' }}>
                  <select
                    className="input"
                    value={rating}
                    onChange={e => setRating(e.target.value as any)}
                    style={{ width: '100%', paddingLeft: 36 }}
                  >
                    <option value="Excellent">★ Excellent (Top Tier)</option>
                    <option value="Good">★ Good (Standard Distributor)</option>
                    <option value="Standard">★ Average (Regular Supplier)</option>
                  </select>
                  <Award size={16} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                </div>
              </div>
            </div>

            {/* Address & GST Number */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  Warehouse / Depot Address
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="e.g. Peenya Industrial Area, Bengaluru"
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    style={{ width: '100%', paddingLeft: 36 }}
                  />
                  <MapPin size={15} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  GSTIN / Drug License No.
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="e.g. 29AAAAA0000A1Z5"
                    value={gstNumber}
                    onChange={e => setGstNumber(e.target.value)}
                    style={{ width: '100%', paddingLeft: 36 }}
                  />
                  <FileText size={15} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                </div>
              </div>
            </div>

            {/* Active Batches & Purchases */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  Initial Active Batches
                </label>
                <input
                  type="number"
                  min="0"
                  className="input"
                  placeholder="0"
                  value={batches}
                  onChange={e => setBatches(Math.max(0, parseInt(e.target.value) || 0))}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                  Total Purchases To-Date
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder="₹ 0"
                  value={purchases}
                  onChange={e => setPurchases(e.target.value)}
                  style={{ width: '100%' }}
                />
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
              justifyContent: 'flex-end',
              gap: 10,
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleClose}
              disabled={isSubmitting}
              style={{ padding: '8px 16px', fontSize: 13 }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting || !name.trim()}
              style={{
                padding: '8px 20px',
                fontSize: 13,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <Plus size={16} />
              {isSubmitting ? 'Adding Supplier...' : 'Add Supplier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


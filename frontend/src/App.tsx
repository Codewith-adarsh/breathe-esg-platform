import { useState, useEffect } from 'react';

import {
  TrendingUp,
  Upload,
  Layers,
  AlertTriangle,
  CheckSquare,
  FileText,
  RefreshCw,
  Clock,
  User,
  AlertCircle
} from 'lucide-react';

import { ApiService } from './services/api';

import Dashboard from './pages/Dashboard';
import Login from './pages/Login';

import type {
  Facility,
  IngestionJob,
  NormalizedRecord,
  AuditLog
} from './services/api';

export default function App() {

  const token = localStorage.getItem("token");

  if (!token) {
    return <Login />;
  }

  const [activeTab, setActiveTab] = useState<
    'dashboard' |
    'upload' |
    'batches' |
    'flagged' |
    'approved' |
    'audit'
  >('dashboard');

  const [isMockMode] = useState(true);

  const [, setFacilities] =
    useState<Facility[]>([]);

  const [jobs, setJobs] =
    useState<IngestionJob[]>([]);

  const [records, setRecords] =
    useState<NormalizedRecord[]>([]);

  const [auditLogs, setAuditLogs] =
    useState<AuditLog[]>([]);

  const [selectedRecord, setSelectedRecord] =
    useState<NormalizedRecord | null>(null);

  const [refreshTrigger, setRefreshTrigger] =
    useState(0);

  useEffect(() => {

    ApiService.setMockMode(isMockMode);

    loadData();

  }, [isMockMode, refreshTrigger]);

  useEffect(() => {

    const timer = setInterval(() => {

      if (
        jobs.some(
          j =>
            j.status === 'QUEUED' ||
            j.status === 'PROCESSING'
        )
      ) {
        loadData();
      }

    }, 2000);

    return () => clearInterval(timer);

  }, [jobs]);

  const loadData = async () => {

    try {

      const facs =
        await ApiService.getFacilities();

      setFacilities(facs);

      const loadedJobs =
        await ApiService.getJobs();

      setJobs(loadedJobs);

      const loadedRecords =
        await ApiService.getRecords();

      setRecords(loadedRecords);

      const logs =
        await ApiService.getAuditHistory();

      setAuditLogs(logs);

    } catch (e) {

      console.error(
        'Failed loading platform datasets',
        e
      );

    }
  };

  const forceRefresh = () =>
    setRefreshTrigger(prev => prev + 1);

  return (

    <div className="app-container">

      {/* Sidebar */}
      <aside className="sidebar">

        <div className="logo-section">

          <h1>
            <span>Breathe ESG</span>

            <span className="logo-badge">
              OPS
            </span>
          </h1>

        </div>

        <nav className="nav-links">

          <div
            className={`nav-link ${
              activeTab === 'dashboard'
                ? 'active'
                : ''
            }`}
            onClick={() => {
              setActiveTab('dashboard');
              setSelectedRecord(null);
            }}
          >

            <TrendingUp size={16} />

            <span>
              Analytics Dashboard
            </span>

          </div>

          <div
            className={`nav-link ${
              activeTab === 'upload'
                ? 'active'
                : ''
            }`}
            onClick={() => {
              setActiveTab('upload');
              setSelectedRecord(null);
            }}
          >

            <Upload size={16} />

            <span>
              Upload Center
            </span>

          </div>

          <div
            className={`nav-link ${
              activeTab === 'batches'
                ? 'active'
                : ''
            }`}
            onClick={() => {
              setActiveTab('batches');
              setSelectedRecord(null);
            }}
          >

            <Layers size={16} />

            <span>
              Batch Monitor
            </span>

          </div>

          <div
            className={`nav-link ${
              activeTab === 'flagged'
                ? 'active'
                : ''
            }`}
            onClick={() => {
              setActiveTab('flagged');
              setSelectedRecord(null);
            }}
          >

            <AlertTriangle size={16} />

            <span>
              Flagged Queue
            </span>

          </div>

          <div
            className={`nav-link ${
              activeTab === 'approved'
                ? 'active'
                : ''
            }`}
            onClick={() => {
              setActiveTab('approved');
              setSelectedRecord(null);
            }}
          >

            <CheckSquare size={16} />

            <span>
              Approved Ledger
            </span>

          </div>

          <div
            className={`nav-link ${
              activeTab === 'audit'
                ? 'active'
                : ''
            }`}
            onClick={() => {
              setActiveTab('audit');
              setSelectedRecord(null);
            }}
          >

            <FileText size={16} />

            <span>
              Audit Trail
            </span>

          </div>

        </nav>

      </aside>

      {/* Header */}
      <header className="header">

        <div className="header-title-section">

          <h2>

            {activeTab === 'dashboard' &&
              'Analytics Dashboard'}

            {activeTab === 'upload' &&
              'Upload Center'}

            {activeTab === 'batches' &&
              'Ingestion Batches'}

            {activeTab === 'flagged' &&
              'Verification Queue'}

            {activeTab === 'approved' &&
              'Approved Ledger'}

            {activeTab === 'audit' &&
              'Audit Logs'}

          </h2>

        </div>

        <div className="header-actions">

          <button
            onClick={() => {

              localStorage.removeItem(
                "token"
              );

              window.location.reload();

            }}

            style={{
              padding: "10px 18px",
              background: "#ef4444",
              border: "none",
              borderRadius: "8px",
              color: "white",
              cursor: "pointer",
              fontWeight: "bold"
            }}
          >
            Logout
          </button>

          <button
            className="btn"
            onClick={forceRefresh}
          >

            <RefreshCw size={12} />

            <span>Sync</span>

          </button>

        </div>

      </header>

      {/* Main */}
      <main className="main-content">

        {activeTab === 'dashboard' && (
          <Dashboard />
        )}

        {activeTab === 'upload' && (

          <div className="section-card">

            <h3 className="section-title">

              <Upload size={14} />

              <span>
                Upload Center
              </span>

            </h3>

            <p>
              ESG CSV upload system ready.
            </p>

          </div>

        )}

        {activeTab === 'batches' && (

          <div className="section-card">

            <h3 className="section-title">

              <Layers size={14} />

              <span>
                Batch Monitor
              </span>

            </h3>

            {jobs.length === 0 && (
              <p>
                No batches found.
              </p>
            )}

            {jobs.map(j => (

              <div
                key={j.id}
                className="batch-row"
              >

                <span>
                  {j.filename}
                </span>

                <span>
                  {j.status}
                </span>

              </div>

            ))}

          </div>

        )}

        {activeTab === 'flagged' && (

          <div className="section-card">

            <h3 className="section-title">

              <AlertTriangle size={14} />

              <span>
                Flagged Records
              </span>

            </h3>

            {records.length === 0 && (
              <p>
                No flagged records.
              </p>
            )}

            {records.map(r => (

              <div
                key={r.id}
                className="batch-row"
                onClick={() =>
                  setSelectedRecord(r)
                }
              >

                <span>
                  {r.metric_category}
                </span>

                <span>
                  {r.original_value}
                </span>

              </div>

            ))}

          </div>

        )}

        {activeTab === 'approved' && (

          <div className="section-card">

            <h3 className="section-title">

              <CheckSquare size={14} />

              <span>
                Approved Ledger
              </span>

            </h3>

            <p>
              Approved ESG records list.
            </p>

          </div>

        )}

        {activeTab === 'audit' && (

          <div className="section-card">

            <h3 className="section-title">

              <Clock size={14} />

              <span>
                Audit Logs
              </span>

            </h3>

            {auditLogs.length === 0 && (
              <p>
                No audit logs found.
              </p>
            )}

            {auditLogs.map(log => (

              <div
                key={log.id}
                className="timeline-item"
              >

                <User size={12} />

                <span>
                  {log.action_type}
                </span>

              </div>

            ))}

          </div>

        )}

      </main>

      {/* Drawer */}
      {selectedRecord && (

        <div className="drawer">

          <div className="drawer-header">

            <h3>
              Review Record
            </h3>

            <button
              className="btn"
              onClick={() =>
                setSelectedRecord(null)
              }
            >
              Close
            </button>

          </div>

          <div className="drawer-content">

            <div className="alert-card">

              <AlertCircle size={16} />

              <div>

                <strong>
                  {selectedRecord.metric_category}
                </strong>

                <p>
                  {selectedRecord.original_value}
                  {' '}
                  {selectedRecord.original_unit}
                </p>

              </div>

            </div>

          </div>

        </div>

      )}

    </div>
  );
}
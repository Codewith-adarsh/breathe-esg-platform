import React, { useState, useEffect } from 'react';
import { 
  Upload, 
  Layers, 
  AlertTriangle, 
  CheckSquare, 
  FileText, 
  Database, 
  TrendingUp, 
  AlertCircle, 
  CheckCircle2, 
  XCircle, 
  ChevronRight, 
  RefreshCw,
  Clock,
  User,
  ExternalLink,
  Info
} from 'lucide-react';
import { ApiService } from './services/api';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import type { 
  Facility, 
  IngestionJob, 

  NormalizedRecord, 
  SuspiciousFlag, 
  AuditLog 
} from './services/api';

const SAMPLE_CSV_CONTENT = `Facility Name,Scope,Utility Type,Amount,Unit,Start Date,End Date
New York Head Office,SCOPE_2,electricity,2500,kWh,2026-02-01,2026-02-28
New York Head Office,SCOPE_2,electricity,99000,kWh,2026-03-01,2026-03-31
London Branch,SCOPE_1,diesel,120,Liters,2026-02-01,2026-02-28
London Branch,SCOPE_2,electricity,4800,kWh,2026-02-01,2026-02-28
London Branch,SCOPE_2,electricity,4000,kWh,2026-02-15,2026-03-15
New York Head Office,SCOPE_1,natural_gas,-400,Therm,2026-02-01,2026-02-28`;

export default function App() {
  const token = localStorage.getItem("token");

if (!token) {
  return <Login />;
}
const [activeTab, setActiveTab] = useState<
'dashboard' | 'upload' | 'batches' | 'flagged' | 'approved' | 'audit'
>('dashboard');
  const [isMockMode, setIsMockMode] = useState<boolean>(true);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [jobs, setJobs] = useState<IngestionJob[]>([]);
  const [records, setRecords] = useState<NormalizedRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<NormalizedRecord | null>(null);
  
  // Refresh toggles
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Global Sync
  useEffect(() => {
    ApiService.setMockMode(isMockMode);
    loadData();
  }, [isMockMode, refreshTrigger]);

  // Polling for active jobs
  useEffect(() => {
    const timer = setInterval(() => {
      if (jobs.some(j => j.status === 'QUEUED' || j.status === 'PROCESSING')) {
        loadData();
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [jobs]);

  const loadData = async () => {
    try {
      const facs = await ApiService.getFacilities();
      setFacilities(facs);
      
      const loadedJobs = await ApiService.getJobs();
      setJobs(loadedJobs);
      
      const loadedRecords = await ApiService.getRecords();
      setRecords(loadedRecords);
      
      const logs = await ApiService.getAuditHistory();
      setAuditLogs(logs);
    } catch (e) {
      console.error('Failed loading platform datasets', e);
    }
  };

  const forceRefresh = () => setRefreshTrigger(prev => prev + 1);

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="logo-section">
          <h1>
            <span>Breathe ESG</span>
            <span className="logo-badge">OPS</span>
          </h1>
        </div>
        
        <nav className="nav-links">
          <div 
  className={`nav-link ${activeTab === 'dashboard' ? 'active' : ''}`}
  onClick={() => { setActiveTab('dashboard'); setSelectedRecord(null); }}
>
  <TrendingUp size={16} />
  <span>Analytics Dashboard</span>
</div>
          <div 
            className={`nav-link ${activeTab === 'upload' ? 'active' : ''}`}
            onClick={() => { setActiveTab('upload'); setSelectedRecord(null); }}
          >
            <Upload size={16} />
            <span>Upload Center</span>
          </div>
          <div 
            className={`nav-link ${activeTab === 'batches' ? 'active' : ''}`}
            onClick={() => { setActiveTab('batches'); setSelectedRecord(null); }}
          >
            <Layers size={16} />
            <span>Batch Monitor</span>
            {jobs.some(j => j.status === 'PROCESSING') && (
              <span className="indicator mock" style={{ marginLeft: 'auto' }} />
            )}
          </div>
          <div 
            className={`nav-link ${activeTab === 'flagged' ? 'active' : ''}`}
            onClick={() => { setActiveTab('flagged'); setSelectedRecord(null); }}
          >
            <AlertTriangle size={16} />
            <span>Flagged Queue</span>
            {records.filter(r => r.status === 'FLAGGED' || r.status === 'PENDING_APPROVAL').length > 0 && (
              <span className="logo-badge" style={{ marginLeft: 'auto', background: 'var(--color-warning)', color: 'black' }}>
                {records.filter(r => r.status === 'FLAGGED' || r.status === 'PENDING_APPROVAL').length}
              </span>
            )}
          </div>
          <div 
            className={`nav-link ${activeTab === 'approved' ? 'active' : ''}`}
            onClick={() => { setActiveTab('approved'); setSelectedRecord(null); }}
          >
            <CheckSquare size={16} />
            <span>Approved Ledger</span>
          </div>
          <div 
            className={`nav-link ${activeTab === 'audit' ? 'active' : ''}`}
            onClick={() => { setActiveTab('audit'); setSelectedRecord(null); }}
          >
            <FileText size={16} />
            <span>Audit Trail</span>
          </div>
        </nav>

        <footer className="sidebar-footer">
          <div className="connection-pill">
            <span className={`indicator ${isMockMode ? 'mock' : ''}`} />
            <span>{isMockMode ? 'Mock Database Active' : 'Live API Mode'}</span>
          </div>
        </footer>
      </aside>

      {/* Main Header */}
      <header className="header">
        <div className="header-title-section">
          <h2>
            {activeTab === 'upload' && 'Upload Center'}
            {activeTab === 'batches' && 'Ingestion Batches'}
            {activeTab === 'flagged' && 'Verification & Exceptions Queue'}
            {activeTab === 'approved' && 'Committed ESG Ledger'}
            {activeTab === 'audit' && 'System Compliance Audit Logs'}
          </h2>
        </div>
        
        <div className="header-actions">
          <button
  onClick={() => {

    localStorage.removeItem("token");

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
          <div className="toggle-container">
            <span>Offline Mock Mode</span>
            <label className="switch">
              <input 
                type="checkbox" 
                checked={isMockMode}
                onChange={(e) => {
                  setIsMockMode(e.target.checked);
                  setSelectedRecord(null);
                }} 
              />
              <span className="slider"></span>
            </label>
          </div>
          
          <button className="btn" onClick={forceRefresh}>
            <RefreshCw size={12} />
            <span>Sync</span>
          </button>
        </div>
      </header>

      {/* Central View Dashboard */}
      <main className="main-content">

  {activeTab === 'dashboard' && (
    <Dashboard />
  )}

  {activeTab === 'upload' && (
    <UploadView jobs={jobs} onUploadComplete={forceRefresh} />
  )}

  {activeTab === 'batches' && (
    <BatchesView jobs={jobs} onJobSelect={() => setActiveTab('flagged')} />
  )}

  {activeTab === 'flagged' && (
    <FlaggedQueueView 
      records={records.filter(r => r.status === 'FLAGGED' || r.status === 'PENDING_APPROVAL')} 
      selectedRecord={selectedRecord}
      setSelectedRecord={setSelectedRecord}
      onActionComplete={forceRefresh}
    />
  )}

  {activeTab === 'approved' && (
    <ApprovedLedgerView 
      records={records.filter(r => r.status === 'APPROVED' || r.status === 'REJECTED')}
      selectedRecord={selectedRecord}
      setSelectedRecord={setSelectedRecord}
      onActionComplete={forceRefresh}
    />
  )}

  {activeTab === 'audit' && (
    <AuditTrailView auditLogs={auditLogs} />
  )}
</main>

      {/* Detail Slide Drawer */}
      {selectedRecord && (
        <ReviewDrawer 
          record={selectedRecord} 
          onClose={() => setSelectedRecord(null)} 
          onActionComplete={() => {
            setSelectedRecord(null);
            forceRefresh();
          }}
        />
      )}
    </div>
  );
}

// ==========================================
// VIEW 1: UPLOAD CENTER
// ==========================================
function UploadView({ jobs, onUploadComplete }: { jobs: IngestionJob[], onUploadComplete: () => void }) {
  const [fileContent, setFileContent] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [uploadState, setUploadState] = useState<'idle' | 'uploaded' | 'mapping' | 'submitting'>('idle');
  const [headers, setHeaders] = useState<string[]>([]);
  const [schemaMapping, setSchemaMapping] = useState<Record<string, string>>({
    'facility': '',
    'scope': '',
    'category': '',
    'original_value': '',
    'original_unit': '',
    'start_date': '',
    'end_date': ''
  });

  const handlePreload = () => {
    setFileName('demo_utility_records_2026.csv');
    setFileContent(SAMPLE_CSV_CONTENT);
    setUploadState('uploaded');
    
    // Extract headers
    const lines = SAMPLE_CSV_CONTENT.split('\n');
    if (lines.length > 0) {
      const extractedHeaders = lines[0].split(',').map(h => h.trim());
      setHeaders(extractedHeaders);
      
      // Auto-map matching fields for ease
      setSchemaMapping({
        'facility': 'Facility Name',
        'scope': 'Scope',
        'category': 'Utility Type',
        'original_value': 'Amount',
        'original_unit': 'Unit',
        'start_date': 'Start Date',
        'end_date': 'End Date'
      });
    }
  };

  const handleFileDrop = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setFileContent(text);
      setUploadState('uploaded');
      
      const lines = text.split('\n');
      if (lines.length > 0) {
        const extractedHeaders = lines[0].split(',').map(h => h.trim());
        setHeaders(extractedHeaders);
      }
    };
    reader.readAsText(file);
  };

  const startHeaderMapping = () => {
    setUploadState('mapping');
  };

  const triggerIngestPipeline = async () => {
    setUploadState('submitting');
    try {
      // 1. Get pre-signed upload URL / mock register job
      const { upload_url, data_source_id } = await ApiService.getUploadUrl(fileName);
      
      // 2. Upload file content to S3 / session mock
      await ApiService.uploadFile(upload_url, fileContent);
      
      // 3. Trigger back-end Celery process
      // Invert mapping for API (Target -> Source to Source -> Target)
      const mappedPayload: Record<string, string> = {};
      Object.entries(schemaMapping).forEach(([target, source]) => {
        if (source) mappedPayload[source] = target;
      });

      await ApiService.triggerIngestion(data_source_id, mappedPayload, upload_url);
      
      // Reset view state
      setUploadState('idle');
      setFileName('');
      setFileContent('');
      onUploadComplete();
    } catch (err) {
      alert(`Ingestion dispatch failed: ${err}`);
      setUploadState('mapping');
    }
  };

  return (
    <div className="view-container">
      <div className="section-card upload-grid">
        <div>
          <h3 className="section-title">
            <Upload size={14} />
            <span>Ingestion Terminal</span>
          </h3>
          
          <div className="form-group">
            <label>Load Demonstration Data</label>
            <button className="btn btn-primary" onClick={handlePreload} style={{ width: '100%' }}>
              Preload Sample ESG CSV Dataset (With Outliers)
            </button>
          </div>
          
          <div style={{ margin: '16px 0', textAlign: 'center', color: 'var(--text-muted)' }}>— OR —</div>

          <div className="form-group">
            <label>Upload CSV File</label>
            <div className="dropzone" onClick={() => document.getElementById('csv-file-input')?.click()}>
              <input 
                id="csv-file-input" 
                type="file" 
                accept=".csv" 
                style={{ display: 'none' }}
                onChange={handleFileDrop}
              />
              <Upload size={24} className="text-secondary" />
              <p>Drag file here or click to browse</p>
              {fileName && <div className="file-info">{fileName}</div>}
            </div>
          </div>

          {uploadState === 'uploaded' && (
            <button className="btn btn-primary" onClick={startHeaderMapping} style={{ width: '100%', marginTop: '10px' }}>
              Define Structural Mappings
            </button>
          )}
        </div>

        {uploadState === 'mapping' && (
          <div className="mapping-panel">
            <h3 className="section-title">
              <Layers size={14} />
              <span>Define Column Bindings</span>
            </h3>
            <p className="progress-text" style={{ marginBottom: '14px' }}>
              Map the headers found in your CSV file to the system's standard database fields.
            </p>

            <div className="table-wrapper" style={{ marginBottom: '16px' }}>
              {Object.keys(schemaMapping).map((targetField) => (
                <div className="mapping-row" key={targetField}>
                  <span className="source-label" style={{ textTransform: 'capitalize' }}>
                    {targetField.replace('_', ' ')}:
                  </span>
                  <select 
                    className="select-input"
                    value={schemaMapping[targetField]}
                    onChange={(e) => setSchemaMapping(prev => ({ ...prev, [targetField]: e.target.value }))}
                  >
                    <option value="">-- Choose CSV Column --</option>
                    {headers.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </div>

            <button 
              className="btn btn-primary" 
              onClick={triggerIngestPipeline} 
              style={{ width: '100%' }}
              disabled={Object.values(schemaMapping).some(v => v === '')}
            >
              Dispatch Ingest Job to Celery Queue
            </button>
          </div>
        )}

        {uploadState === 'submitting' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
            <RefreshCw size={24} className="indicator mock" style={{ animation: 'spin 2s linear infinite' }} />
            <p style={{ marginTop: '12px', fontWeight: 'bold' }}>Executing pre-signed transfer & triggering queues...</p>
          </div>
        )}
      </div>

      <div className="section-card">
        <h3 className="section-title">Recent Ingestion Batches</h3>
        <div className="batch-list">
          {jobs.slice(0, 3).map(j => (
            <div className="batch-row" key={j.id}>
              <div className="batch-info">
                <span className="batch-title">{j.filename}</span>
                <span className="batch-meta">ID: {j.id} | Uploaded: {new Date(j.created_at).toLocaleTimeString()}</span>
              </div>
              <span className={`badge badge-${j.status === 'COMPLETED' ? 'clean' : j.status === 'PROCESSING' || j.status === 'QUEUED' ? 'info' : 'error'}`}>
                {j.status}
              </span>
            </div>
          ))}
          {jobs.length === 0 && <p className="progress-text">No active uploads found in local workspace.</p>}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// VIEW 2: BATCH MONITOR
// ==========================================
function BatchesView({ jobs, onJobSelect }: { jobs: IngestionJob[], onJobSelect: () => void }) {
  return (
    <div className="view-container">
      <div className="section-card">
        <h3 className="section-title">
          <Layers size={14} />
          <span>Active & Historical Upload Batches</span>
        </h3>
        <p className="progress-text" style={{ marginBottom: '16px' }}>
          Real-time tracking of files queued in the background Celery parser. Click completed jobs to view records.
        </p>

        <div className="batch-list">
          {jobs.map(j => (
            <div 
              className="batch-row" 
              key={j.id} 
              style={{ cursor: j.status === 'COMPLETED' || j.status === 'PARTIALLY_FAILED' ? 'pointer' : 'default' }}
              onClick={() => {
                if (j.status === 'COMPLETED' || j.status === 'PARTIALLY_FAILED') onJobSelect();
              }}
            >
              <div className="batch-info" style={{ flexGrow: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span className="batch-title">{j.filename}</span>
                  {j.status === 'PROCESSING' && <span className="indicator mock" />}
                </div>
                <span className="batch-meta">
                  Job ID: {j.id} | Region Path: {j.s3_key.split('/')[0]} | Registered: {new Date(j.created_at).toLocaleString()}
                </span>
                {j.error_summary && (
                  <span className="progress-text" style={{ color: 'var(--color-error)', marginTop: '4px' }}>
                    Error: {j.error_summary}
                  </span>
                )}
                {(j.status === 'QUEUED' || j.status === 'PROCESSING') && (
                  <div style={{ width: '80%' }}>
                    <div className="progress-container">
                      <div 
                        className="progress-bar" 
                        style={{ width: j.status === 'QUEUED' ? '15%' : '65%' }}
                      />
                    </div>
                    <span className="progress-text">
                      {j.status === 'QUEUED' ? 'Waiting in Redis Broker queue...' : 'Celery worker processing row validation rules...'}
                    </span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <span className={`badge badge-${j.status === 'COMPLETED' ? 'clean' : j.status === 'PROCESSING' || j.status === 'QUEUED' ? 'info' : 'error'}`}>
                  {j.status}
                </span>
                {(j.status === 'COMPLETED' || j.status === 'PARTIALLY_FAILED') && <ChevronRight size={14} className="text-secondary" />}
              </div>
            </div>
          ))}
          {jobs.length === 0 && <p className="progress-text" style={{ textAlign: 'center', padding: '40px 0' }}>No ingestion batches found. Go to Upload Center to process files.</p>}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// VIEW 3: FLAGGED EXCEPTIONS QUEUE
// ==========================================
function FlaggedQueueView({ 
  records, 
  selectedRecord, 
  setSelectedRecord, 
  onActionComplete 
}: { 
  records: NormalizedRecord[], 
  selectedRecord: NormalizedRecord | null,
  setSelectedRecord: (r: NormalizedRecord) => void,
  onActionComplete: () => void 
}) {
  const [filterCategory, setFilterCategory] = useState<string>('');

  const filtered = filterCategory 
    ? records.filter(r => r.metric_category === filterCategory) 
    : records;

  return (
    <div className="view-container">
      <div className="section-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 className="section-title" style={{ marginBottom: 0 }}>
            <AlertTriangle size={14} className="text-warning" />
            <span>Verification Inbox ({filtered.length} pending items)</span>
          </h3>
          
          <select 
            className="select-input" 
            style={{ width: '180px' }}
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="">All Categories</option>
            <option value="electricity">Electricity</option>
            <option value="natural_gas">Natural Gas</option>
            <option value="diesel">Diesel</option>
          </select>
        </div>

        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Record ID</th>
                <th>Facility</th>
                <th>Category</th>
                <th>Reporting Period</th>
                <th>Ingested Value</th>
                <th>CO2e (tonnes)</th>
                <th>Status</th>
                <th>Issue Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(r => {
                const isSelected = selectedRecord?.id === r.id;
                const critical = r.suspicious_flags.some(f => f.severity === 'CRITICAL');
                
                return (
                  <tr 
                    key={r.id} 
                    className={`${isSelected ? 'selected' : ''} ${r.status === 'FLAGGED' ? (critical ? 'row-critical' : 'row-flagged') : ''}`}
                    onClick={() => setSelectedRecord(r)}
                  >
                    <td className="mono">{r.id.substring(0, 8)}...</td>
                    <td>{r.facility_name || r.facility_id}</td>
                    <td style={{ textTransform: 'capitalize' }}>{r.metric_category.replace('_', ' ')}</td>
                    <td className="mono" style={{ fontSize: '11px' }}>
                      {r.reporting_period_start} to {r.reporting_period_end}
                    </td>
                    <td className="mono" style={{ fontWeight: 'bold' }}>
                      {r.original_value.toLocaleString()} {r.original_unit}
                    </td>
                    <td className="mono">
                      {r.calculated_co2e !== null && r.calculated_co2e !== undefined ? r.calculated_co2e.toFixed(3) : '—'}
                    </td>
                    <td>
                      <span className={`badge badge-${r.status === 'FLAGGED' ? 'warning' : 'info'}`}>
                        {r.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td style={{ maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {r.suspicious_flags.length > 0 ? r.suspicious_flags[0].reason : r.analyst_notes || 'Clean record, ready for approval'}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    No pending items in verification queue. Use the Upload Center to load new data.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// VIEW 4: COMMITTED LEDGER
// ==========================================
function ApprovedLedgerView({ 
  records, 
  selectedRecord, 
  setSelectedRecord,
  onActionComplete 
}: { 
  records: NormalizedRecord[],
  selectedRecord: NormalizedRecord | null,
  setSelectedRecord: (r: NormalizedRecord) => void,
  onActionComplete: () => void 
}) {
  return (
    <div className="view-container">
      <div className="section-card">
        <h3 className="section-title">
          <CheckSquare size={14} className="text-clean" />
          <span>Locked Production Ledger</span>
        </h3>
        <p className="progress-text" style={{ marginBottom: '16px' }}>
          List of approved, auditable ESG records committed to environmental dashboards, and rejected rows removed from reporting.
        </p>

        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Record ID</th>
                <th>Facility</th>
                <th>Category</th>
                <th>Period</th>
                <th>Normalized Usage</th>
                <th>CO2e (tonnes)</th>
                <th>Status</th>
                <th>Last Update</th>
              </tr>
            </thead>
            <tbody>
              {records.map(r => {
                const isSelected = selectedRecord?.id === r.id;
                return (
                  <tr 
                    key={r.id}
                    className={isSelected ? 'selected' : ''}
                    onClick={() => setSelectedRecord(r)}
                  >
                    <td className="mono">{r.id.substring(0, 8)}...</td>
                    <td>{r.facility_name || r.facility_id}</td>
                    <td style={{ textTransform: 'capitalize' }}>{r.metric_category.replace('_', ' ')}</td>
                    <td className="mono" style={{ fontSize: '11px' }}>
                      {r.reporting_period_start} to {r.reporting_period_end}
                    </td>
                    <td className="mono" style={{ fontWeight: 'bold' }}>
                      {r.normalized_value.toLocaleString()} {r.normalized_unit}
                    </td>
                    <td className="mono">
                      {r.calculated_co2e !== null && r.calculated_co2e !== undefined ? r.calculated_co2e.toFixed(3) : '—'}
                    </td>
                    <td>
                      <span className={`badge badge-${r.status === 'APPROVED' ? 'clean' : 'error'}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="mono" style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {new Date(r.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                );
              })}
              {records.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    No committed ledger entries. Approve items in the Flagged Queue to lock records.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// VIEW 5: AUDIT TRAIL
// ==========================================
function AuditTrailView({ auditLogs }: { auditLogs: AuditLog[] }) {
  return (
    <div className="view-container">
      <div className="section-card">
        <h3 className="section-title">
          <Clock size={14} />
          <span>System Compliance & Modification Log</span>
        </h3>
        <p className="progress-text" style={{ marginBottom: '20px' }}>
          Immutable ledger recording user logins, file uploads, overrides, and manual edit snapshots for regulatory auditing.
        </p>

        <div className="timeline">
          {auditLogs.map(log => (
            <div className="timeline-item" key={log.id}>
              <span className="timeline-dot active" />
              <div className="timeline-content">
                <div className="timeline-header">
                  <span className="timeline-actor">
                    <User size={10} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                    Analyst ({log.actor_id.substring(0, 8)}...)
                  </span>
                  <span>{new Date(log.timestamp).toLocaleString()}</span>
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0' }}>
                  <span className="timeline-action">{log.action_type}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    Target: {log.target_entity} ({log.target_id.substring(0, 8)}...)
                  </span>
                  <span className="progress-text" style={{ marginLeft: 'auto', fontSize: '9px' }}>
                    IP: {log.ip_address}
                  </span>
                </div>

                {log.justification && (
                  <div className="timeline-justification">
                    <strong>Justification:</strong> "{log.justification}"
                  </div>
                )}

                {/* Diff Engine Visualizer */}
                {log.before_state && log.after_state && (
                  <div className="diff-grid">
                    <div className="diff-box">
                      - {log.before_state.normalized_value} {log.before_state.normalized_unit} ({log.before_state.status})
                    </div>
                    <div className="diff-box added">
                      + {log.after_state.normalized_value} {log.after_state.normalized_unit} ({log.after_state.status})
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
          {auditLogs.length === 0 && <p className="progress-text">No audit transactions written to ledger.</p>}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// COMPONENT: REVIEW DRAWER (Slide Panel)
// ==========================================
function ReviewDrawer({ 
  record, 
  onClose, 
  onActionComplete 
}: { 
  record: NormalizedRecord, 
  onClose: () => void, 
  onActionComplete: () => void 
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState<string>(record.original_value.toString());
  const [justification, setJustification] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const critical = record.suspicious_flags.some(f => f.severity === 'CRITICAL');

  const handleOverride = async () => {
    if (!justification || justification.length < 5) {
      alert('You must provide a detailed justification (min 5 characters) for overrides.');
      return;
    }
    setSubmitting(true);
    try {
      await ApiService.overrideFlag(record.id, justification);
      onActionComplete();
    } catch (e) {
      alert(`Action failed: ${e}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSave = async () => {
    const val = parseFloat(editValue);
    if (isNaN(val)) {
      alert('Value must be a valid number.');
      return;
    }
    if (!justification || justification.length < 5) {
      alert('You must provide a justification note detailing the typo correction.');
      return;
    }
    setSubmitting(true);
    try {
      await ApiService.editRecord(record.id, val, justification);
      onActionComplete();
    } catch (e) {
      alert(`Save failed: ${e}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async () => {
    setSubmitting(true);
    try {
      await ApiService.approveRecord(record.id);
      onActionComplete();
    } catch (e) {
      alert(`Approval failed: ${e}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!justification || justification.length < 5) {
      alert('You must provide a rejection justification note.');
      return;
    }
    setSubmitting(true);
    try {
      await ApiService.rejectRecord(record.id, justification);
      onActionComplete();
    } catch (e) {
      alert(`Rejection failed: ${e}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <div className="drawer">
        <div className="drawer-header">
          <div>
            <h3>Review Record</h3>
            <span className="progress-text">ID: {record.id}</span>
          </div>
          <button className="btn" onClick={onClose} style={{ padding: '4px 8px' }}>Close</button>
        </div>

        <div className="drawer-content">
          {/* Active flags warnings */}
          {record.suspicious_flags.map(f => (
            <div className={`alert-card ${f.severity === 'CRITICAL' ? 'critical' : ''}`} key={f.id}>
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <div className="alert-card-info">
                <span className="alert-title">{f.flag_type} ({f.severity})</span>
                <span className="alert-desc">{f.reason}</span>
              </div>
            </div>
          ))}

          {/* Raw vs Normalized Diff */}
          <div className="comparison-grid">
            <div className="comparison-box">
              <h4>Raw Upload Value</h4>
              <div className="kv-pair">
                <span className="lbl">Facility:</span>
                <span className="val">{record.dynamic_attributes?.["Facility Name"] || record.dynamic_attributes?.["Facility"] || '—'}</span>
              </div>
              <div className="kv-pair">
                <span className="lbl">Usage:</span>
                <span className="val">{record.original_value}</span>
              </div>
              <div className="kv-pair">
                <span className="lbl">Unit:</span>
                <span className="val">{record.original_unit}</span>
              </div>
              <div className="kv-pair">
                <span className="lbl">Start:</span>
                <span className="val">{record.reporting_period_start}</span>
              </div>
            </div>
            
            <div className="comparison-box">
              <h4>Normalized Outputs</h4>
              <div className="kv-pair">
                <span className="lbl">Scope:</span>
                <span className="val" style={{ fontWeight: 'bold' }}>{record.scope}</span>
              </div>
              <div className="kv-pair">
                <span className="lbl">Usage (Standard):</span>
                <span className="val">{record.normalized_value} {record.normalized_unit}</span>
              </div>
              <div className="kv-pair">
                <span className="lbl">Calculated CO2e:</span>
                <span className="val" style={{ color: 'var(--color-clean)', fontWeight: 'bold' }}>
                  {record.calculated_co2e ? `${record.calculated_co2e.toFixed(3)} t` : 'No factor matches'}
                </span>
              </div>
              <div className="kv-pair">
                <span className="lbl">End:</span>
                <span className="val">{record.reporting_period_end}</span>
              </div>
            </div>
          </div>

          {/* Extra utility meta details */}
          <div className="section-card" style={{ padding: '12px' }}>
            <h4 style={{ fontSize: '10px', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>
              File Metadata Context
            </h4>
            {Object.entries(record.dynamic_attributes || {}).map(([k, v]) => (
              <div className="kv-pair" key={k}>
                <span className="lbl">{k}:</span>
                <span className="val">{String(v)}</span>
              </div>
            ))}
          </div>

          {/* Core action configurations */}
          {record.status !== 'APPROVED' && record.status !== 'REJECTED' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {isEditing ? (
                <div className="form-group">
                  <label>Correct Usage Value</label>
                  <input 
                    type="text" 
                    className="text-input" 
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  />
                </div>
              ) : null}

              <div className="form-group">
                <label>Justification Note / Audit Explanation</label>
                <textarea 
                  className="text-area"
                  placeholder="Explain why this outlier is valid (for overrides) or describe the correction made (for edits)..."
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                />
                <span className="progress-text">Mandatory audit ledger input (min 5 characters)</span>
              </div>
            </div>
          )}

          {record.analyst_notes && (
            <div className="timeline-justification" style={{ margin: 0 }}>
              <strong>Analyst Session Notes:</strong> {record.analyst_notes}
            </div>
          )}
        </div>

        <div className="drawer-footer">
          {record.status !== 'APPROVED' && record.status !== 'REJECTED' ? (
            <>
              {isEditing ? (
                <>
                  <button className="btn" onClick={() => setIsEditing(false)} disabled={submitting}>
                    Cancel
                  </button>
                  <button className="btn btn-primary" onClick={handleEditSave} disabled={submitting || justification.length < 5}>
                    Save Correction
                  </button>
                </>
              ) : (
                <>
                  <button className="btn btn-danger" onClick={handleReject} disabled={submitting || justification.length < 5}>
                    Reject Record
                  </button>
                  <button className="btn" onClick={() => setIsEditing(true)} disabled={submitting}>
                    Correct Value
                  </button>
                  {record.status === 'FLAGGED' ? (
                    <button className="btn btn-primary" style={{ background: 'var(--color-warning)', borderColor: 'var(--color-warning)' }} onClick={handleOverride} disabled={submitting || justification.length < 5}>
                      Override Exception
                    </button>
                  ) : (
                    <button className="btn btn-primary" onClick={handleApprove} disabled={submitting}>
                      Approve & Lock
                    </button>
                  )}
                </>
              )}
            </>
          ) : (
            <button className="btn" onClick={onClose}>Done</button>
          )}
        </div>
      </div>
    </>
  );
}

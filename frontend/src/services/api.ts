// Unified API Client and Database Simulator for Breathe ESG Ingestion Platform

export interface Organization {
  id: string;
  name: string;
  created_at: string;
}

export interface Facility {
  id: string;
  organization_id: string;
  name: string;
  region: string;
}

export interface IngestionJob {
  id: string;
  organization_id: string;
  filename: string;
  s3_key: string;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'PARTIALLY_FAILED' | 'FAILED';
  schema_mapping: Record<string, string>;
  error_summary?: string;
  created_at: string;
  updated_at: string;
}

export interface SuspiciousFlag {
  id: string;
  normalized_record_id: string;
  flag_type: 'RANGE_VIOLATION' | 'Z_SCORE_OUTLIER' | 'DUP_PERIOD' | 'DATA_TYPE_MISMATCH';
  reason: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  resolved_by?: string;
  resolved_at?: string;
  resolution_note?: string;
  created_at: string;
}

export interface NormalizedRecord {
  id: string;
  organization_id: string;
  facility_id: string;
  facility_name?: string;
  data_source_id: string;
  raw_record_id: string;
  scope: string;
  metric_category: string;
  original_value: number;
  original_unit: string;
  normalized_value: number;
  normalized_unit: string;
  emission_factor_id?: string;
  calculated_co2e?: number;
  reporting_period_start: string;
  reporting_period_end: string;
  status: 'PENDING_APPROVAL' | 'FLAGGED' | 'APPROVED' | 'REJECTED';
  analyst_notes?: string;
  dynamic_attributes?: Record<string, any>;
  suspicious_flags: SuspiciousFlag[];
  created_at: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actor_id: string;
  action_type: string;
  target_entity: string;
  target_id: string;
  before_state?: Record<string, any>;
  after_state?: Record<string, any>;
  justification?: string;
  ip_address: string;
  user_agent?: string;
}

const BACKEND_URL = 'http://localhost:8000/api/v1';

// --- MOCK DATABASE ENGINE (localStorage-based) ---

const MOCK_ORG_ID = 'e28e4693-832d-45db-9a86-778619623be8';

const SEED_FACILITIES: Facility[] = [
  { id: 'fac-ny', organization_id: MOCK_ORG_ID, name: 'New York Head Office', region: 'US-NY' },
  { id: 'fac-lon', organization_id: MOCK_ORG_ID, name: 'London Branch', region: 'UK-LONDON' }
];

const SEED_HISTORICAL_RECORDS = (): NormalizedRecord[] => {
  const records: NormalizedRecord[] = [];
  const categories = ['electricity', 'natural_gas', 'diesel'];
  
  // Seed 8 clean historical records per facility/category to generate standard deviations for Z-score checks
  SEED_FACILITIES.forEach(fac => {
    categories.forEach(cat => {
      let baseVal = cat === 'electricity' ? 5000 : cat === 'natural_gas' ? 800 : 200;
      let unit = cat === 'electricity' ? 'kWh' : cat === 'natural_gas' ? 'Therm' : 'Gallon';
      let co2eMultiplier = cat === 'electricity' ? 0.000285 : cat === 'natural_gas' ? 0.0053 : 0.01018;

      for (let i = 1; i <= 8; i++) {
        // Random variance +/- 10%
        const val = baseVal * (0.95 + Math.random() * 0.1);
        const dateStr = `2025-0${i}-01`;
        const endStr = `2025-0${i}-28`;
        records.push({
          id: `hist-${fac.id}-${cat}-${i}`,
          organization_id: MOCK_ORG_ID,
          facility_id: fac.id,
          facility_name: fac.name,
          data_source_id: 'seed-source',
          raw_record_id: `raw-seed-${i}`,
          scope: cat === 'electricity' ? 'SCOPE_2' : 'SCOPE_1',
          metric_category: cat,
          original_value: val,
          original_unit: unit,
          normalized_value: val,
          normalized_unit: unit,
          calculated_co2e: val * co2eMultiplier,
          reporting_period_start: dateStr,
          reporting_period_end: endStr,
          status: 'APPROVED',
          suspicious_flags: [],
          created_at: new Date(2025, i - 1, 28).toISOString()
        });
      }
    });
  });
  return records;
};

// Seed Audit Logs
const SEED_AUDIT_LOGS = (): AuditLog[] => [
  {
    id: 'seed-audit-1',
    timestamp: new Date(Date.now() - 3600000 * 24).toISOString(),
    actor_id: '11111111-1111-1111-1111-111111111111',
    action_type: 'SYSTEM_SEED',
    target_entity: 'facilities',
    target_id: 'fac-ny',
    justification: 'System: Initial platform metadata loaded.',
    ip_address: '127.0.0.1',
    user_agent: 'Mock Agent'
  }
];

const initializeMockDB = () => {
  if (!localStorage.getItem('esg_initialized')) {
    localStorage.setItem('esg_facilities', JSON.stringify(SEED_FACILITIES));
    localStorage.setItem('esg_records', JSON.stringify(SEED_HISTORICAL_RECORDS()));
    localStorage.setItem('esg_jobs', JSON.stringify([]));
    localStorage.setItem('esg_audit', JSON.stringify(SEED_AUDIT_LOGS()));
    localStorage.setItem('esg_initialized', 'true');
  }
};

initializeMockDB();

// Helper helpers to load/save mock tables
const getMockData = <T>(key: string): T[] => JSON.parse(localStorage.getItem(key) || '[]');
const saveMockData = <T>(key: string, data: T[]) => localStorage.setItem(key, JSON.stringify(data));

// Math baseline helper
const getHistoricalStats = (facilityId: string, category: string): { mean: number; stddev: number; count: number } => {
  const records = getMockData<NormalizedRecord>('esg_records')
    .filter(r => r.facility_id === facilityId && r.metric_category === category && r.status === 'APPROVED');
  
  if (records.length === 0) return { mean: 0, stddev: 0, count: 0 };
  
  const values = records.map(r => r.normalized_value);
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / values.length;
  
  const variance = values.map(v => Math.pow(v - mean, 2)).reduce((a, b) => a + b, 0) / values.length;
  const stddev = Math.sqrt(variance);
  
  return { mean, stddev, count: values.length };
};

// --- SIMULATED ASYNC PARSER WORKER (browser-side) ---
const simulateParserWorker = (jobId: string, mapping: Record<string, string>, fileContent: string) => {
  const jobs = getMockData<IngestionJob>('esg_jobs');
  const jobIdx = jobs.findIndex(j => j.id === jobId);
  if (jobIdx === -1) return;

  jobs[jobIdx].status = 'PROCESSING';
  jobs[jobIdx].schema_mapping = mapping;
  saveMockData('esg_jobs', jobs);

  setTimeout(() => {
    try {
      const records = getMockData<NormalizedRecord>('esg_records');
      const audit = getMockData<AuditLog>('esg_audit');
      const facilities = getMockData<Facility>('esg_facilities');

      // Simple CSV row parser
      const lines = fileContent.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      if (lines.length < 2) throw new Error('File has no headers or body rows');
      
      const headers = lines[0].split(',').map(h => h.trim());
      
      // Resolve mapping indices
      const idxMap: Record<string, number> = {};
      Object.entries(mapping).forEach(([fileHeader, targetKey]) => {
        const idx = headers.indexOf(fileHeader);
        if (idx !== -1) idxMap[targetKey] = idx;
      });

      const requiredKeys = ['facility', 'scope', 'category', 'original_value', 'original_unit', 'start_date', 'end_date'];
      requiredKeys.forEach(k => {
        if (idxMap[k] === undefined) throw new Error(`Missing mapped key in CSV file structure: ${k}`);
      });

      let failed = 0;
      let total = 0;

      for (let i = 1; i < lines.length; i++) {
        total++;
        const cols = lines[i].split(',').map(c => c.trim());
        const rowId = `rec-${jobId}-${i}`;

        try {
          const rawFacility = cols[idxMap['facility']];
          const rawScope = cols[idxMap['scope']];
          const rawCategory = cols[idxMap['category']].toLowerCase();
          const rawValue = parseFloat(cols[idxMap['original_value']]);
          const rawUnit = cols[idxMap['original_unit']];
          const rawStart = cols[idxMap['start_date']];
          const rawEnd = cols[idxMap['end_date']];

          if (isNaN(rawValue)) throw new Error('Metric usage value is not a valid number');

          // Resolve facility
          const facility = facilities.find(f => f.name.toLowerCase() === rawFacility.toLowerCase() || rawFacility.toLowerCase().includes(f.name.toLowerCase()));
          if (!facility) throw new Error(`Facility '${rawFacility}' is not configured in organization system.`);

          // Standardize Units
          let conversionFactor = 1.0;
          let normalizedUnit = rawUnit;
          if (rawCategory === 'electricity') {
            normalizedUnit = 'kWh';
            if (rawUnit.toLowerCase() === 'mwh') conversionFactor = 1000.0;
            else if (rawUnit.toLowerCase() === 'wh') conversionFactor = 0.001;
          } else if (rawCategory === 'natural_gas') {
            normalizedUnit = 'Therm';
            if (rawUnit.toLowerCase() === 'mmbtu') conversionFactor = 10.0;
            else if (rawUnit.toLowerCase() === 'mcf') conversionFactor = 10.37;
          } else if (rawCategory === 'diesel') {
            normalizedUnit = 'Gallon';
            if (rawUnit.toLowerCase() === 'liters' || rawUnit.toLowerCase() === 'l') conversionFactor = 0.264172;
          }

          const normValue = rawValue * conversionFactor;
          const co2eMultiplier = rawCategory === 'electricity' ? 0.000285 : rawCategory === 'natural_gas' ? 0.0053 : 0.01018;
          const calculatedCO2e = normValue * co2eMultiplier;

          const flags: SuspiciousFlag[] = [];
          const flagRecordId = rowId;

          // Outlier Check 1: Zero/Negative values
          if (rawValue <= 0) {
            flags.push({
              id: `flag-${rowId}-neg`,
              normalized_record_id: flagRecordId,
              flag_type: 'RANGE_VIOLATION',
              reason: `Value ${rawValue} is negative or zero.`,
              severity: 'WARNING',
              status: 'OPEN',
              created_at: new Date().toISOString()
            });
          }

          // Outlier Check 2: Z-Score Outlier Check
          const stats = getHistoricalStats(facility.id, rawCategory);
          if (stats.count >= 5 && stats.stddev > 0) {
            const z = Math.abs(normValue - stats.mean) / stats.stddev;
            if (z > 3.0) {
              flags.push({
                id: `flag-${rowId}-z`,
                normalized_record_id: flagRecordId,
                flag_type: 'Z_SCORE_OUTLIER',
                reason: `Statistical anomaly. Value ${normValue} is ${z.toFixed(2)} standard deviations from the historical mean of ${stats.mean.toFixed(2)} (stddev=${stats.stddev.toFixed(2)}).`,
                severity: 'WARNING',
                status: 'OPEN',
                created_at: new Date().toISOString()
              });
            }
          }

          // Outlier Check 3: Overlapping Period Check
          const duplicate = records.find(r => 
            r.facility_id === facility.id && 
            r.metric_category === rawCategory && 
            r.status === 'APPROVED' &&
            r.reporting_period_start < rawEnd &&
            r.reporting_period_end > rawStart
          );
          if (duplicate) {
            flags.push({
              id: `flag-${rowId}-dup`,
              normalized_record_id: flagRecordId,
              flag_type: 'DUP_PERIOD',
              reason: `Overlap conflict: Facility already has approved records covering ${duplicate.reporting_period_start} to ${duplicate.reporting_period_end}.`,
              severity: 'WARNING',
              status: 'OPEN',
              created_at: new Date().toISOString()
            });
          }

          const hasWarnings = flags.some(f => f.severity === 'WARNING' || f.severity === 'CRITICAL');

          const newRecord: NormalizedRecord = {
            id: rowId,
            organization_id: MOCK_ORG_ID,
            facility_id: facility.id,
            facility_name: facility.name,
            data_source_id: jobId,
            raw_record_id: `raw-${rowId}`,
            scope: rawScope,
            metric_category: rawCategory,
            original_value: rawValue,
            original_unit: rawUnit,
            normalized_value: normValue,
            normalized_unit: normalizedUnit,
            calculated_co2e: calculatedCO2e,
            reporting_period_start: rawStart,
            reporting_period_end: rawEnd,
            status: hasWarnings ? 'FLAGGED' : 'PENDING_APPROVAL',
            suspicious_flags: flags,
            created_at: new Date().toISOString()
          };
          records.push(newRecord);
        } catch (rowErr: any) {
          failed++;
          const failedId = `rec-fail-${jobId}-${i}`;
          records.push({
            id: failedId,
            organization_id: MOCK_ORG_ID,
            facility_id: SEED_FACILITIES[0].id,
            facility_name: SEED_FACILITIES[0].name,
            data_source_id: jobId,
            raw_record_id: `raw-${failedId}`,
            scope: 'UNKNOWN',
            metric_category: 'parsing_failure',
            original_value: 0,
            original_unit: 'unknown',
            normalized_value: 0,
            normalized_unit: 'unknown',
            reporting_period_start: new Date().toISOString().split('T')[0],
            reporting_period_end: new Date().toISOString().split('T')[0],
            status: 'FLAGGED',
            analyst_notes: `Row parsing failed: ${rowErr.message}`,
            suspicious_flags: [{
              id: `flag-fail-${failedId}`,
              normalized_record_id: failedId,
              flag_type: 'DATA_TYPE_MISMATCH',
              reason: `Failed parsing row index ${i}: ${rowErr.message}`,
              severity: 'CRITICAL',
              status: 'OPEN',
              created_at: new Date().toISOString()
            }],
            created_at: new Date().toISOString()
          });
        }
      }

      // Finalize Job
      const updatedJobs = getMockData<IngestionJob>('esg_jobs');
      const jobIdx2 = updatedJobs.findIndex(j => j.id === jobId);
      if (jobIdx2 !== -1) {
        if (failed === 0) {
          updatedJobs[jobIdx2].status = 'COMPLETED';
        } else if (failed < total) {
          updatedJobs[jobIdx2].status = 'PARTIALLY_FAILED';
          updatedJobs[jobIdx2].error_summary = `Completed with errors. ${failed} of ${total} rows failed parsing/validating.`;
        } else {
          updatedJobs[jobIdx2].status = 'FAILED';
          updatedJobs[jobIdx2].error_summary = 'All rows failed structural validation checks.';
        }
        saveMockData('esg_jobs', updatedJobs);
      }
      
      saveMockData('esg_records', records);
      
      // Log job execution
      audit.push({
        id: `audit-${jobId}`,
        timestamp: new Date().toISOString(),
        actor_id: '11111111-1111-1111-1111-111111111111',
        action_type: 'FILE_INGEST',
        target_entity: 'data_sources',
        target_id: jobId,
        justification: `System: Processed ${total} rows. Clean: ${total - failed}, Flagged/Failed: ${failed}.`,
        ip_address: '127.0.0.1'
      });
      saveMockData('esg_audit', audit);

    } catch (globalErr: any) {
      const updatedJobs = getMockData<IngestionJob>('esg_jobs');
      const jobIdx2 = updatedJobs.findIndex(j => j.id === jobId);
      if (jobIdx2 !== -1) {
        updatedJobs[jobIdx2].status = 'FAILED';
        updatedJobs[jobIdx2].error_summary = `Pipeline crashed: ${globalErr.message}`;
        saveMockData('esg_jobs', updatedJobs);
      }
    }
  }, 2500); // 2.5s delay to visually demonstrate background task processing
};

// --- SERVICE IMPLEMENTATION (Switchable between Live and Mock) ---

export class ApiService {
  private static isMock: boolean = true; // Defaults to offline mock mode for immediate testing

  static setMockMode(enabled: boolean) {
    this.isMock = enabled;
  }

  static getMockMode(): boolean {
    return this.isMock;
  }

  // Helper to fetch list of facilities
  static async getFacilities(): Promise<Facility[]> {
    if (this.isMock) {
      return getMockData<Facility>('esg_facilities');
    }
    await fetch(`${BACKEND_URL}/records?organization_id=${MOCK_ORG_ID}`);
    return SEED_FACILITIES;
  }

  // 1. Upload Center: Request Pre-signed Upload URL
  static async getUploadUrl(filename: string): Promise<{ upload_url: string; s3_key: string; data_source_id: string }> {
    if (this.isMock) {
      const mockId = `job-${Math.floor(Math.random() * 10000)}`;
      const s3Key = `${MOCK_ORG_ID}/uploads/${mockId}/${filename}`;
      
      const newJob: IngestionJob = {
        id: mockId,
        organization_id: MOCK_ORG_ID,
        filename,
        s3_key: s3Key,
        status: 'QUEUED',
        schema_mapping: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      const jobs = getMockData<IngestionJob>('esg_jobs');
      jobs.unshift(newJob);
      saveMockData('esg_jobs', jobs);

      return {
        upload_url: `local-mock-storage://${s3Key}`,
        s3_key: s3Key,
        data_source_id: mockId
      };
    }

    const res = await fetch(`${BACKEND_URL}/ingestion/get-upload-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, organization_id: MOCK_ORG_ID })
    });
    if (!res.ok) throw new Error('Failed generating S3 upload endpoint');
    return res.json();
  }

  // 2. Binary Upload mock wrapper (Live uses standard S3 PUT, mock saves file text string)
  static async uploadFile(uploadUrl: string, fileData: string): Promise<void> {
    if (this.isMock) {
      // Temporarily store file content string in mock session storage mapped to upload url key
      sessionStorage.setItem(uploadUrl, fileData);
      return;
    }

    // Direct S3 Upload
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: fileData
    });
    if (!res.ok) throw new Error('File transfer upload failed');
  }

  // 3. Trigger Ingest Execution Task
  static async triggerIngestion(dataSourceId: string, mapping: Record<string, string>, uploadUrl: string): Promise<void> {
    if (this.isMock) {
      const fileContent = sessionStorage.getItem(uploadUrl) || '';
      simulateParserWorker(dataSourceId, mapping, fileContent);
      return;
    }

    const res = await fetch(`${BACKEND_URL}/ingestion/trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data_source_id: dataSourceId, schema_mapping: mapping })
    });
    if (!res.ok) throw new Error('Failed to launch ingestion process');
  }

  // 4. Get jobs / data sources listing
  static async getJobs(): Promise<IngestionJob[]> {
    if (this.isMock) {
      return getMockData<IngestionJob>('esg_jobs');
    }
    // Mock return of list since API retrieves job statuses individually. Fallback to mock state.
    return getMockData<IngestionJob>('esg_jobs');
  }

  // 5. Fetch Records Grid
  static async getRecords(status?: string, facilityId?: string): Promise<NormalizedRecord[]> {
    if (this.isMock) {
      let records = getMockData<NormalizedRecord>('esg_records');
      if (status) records = records.filter(r => r.status === status);
      if (facilityId) records = records.filter(r => r.facility_id === facilityId);
      return records.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }

    let url = `${BACKEND_URL}/records?organization_id=${MOCK_ORG_ID}`;
    if (status) url += `&status=${status}`;
    if (facilityId) url += `&facility_id=${facilityId}`;
    
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to retrieve records');
    return res.json();
  }

  // 6. Action: Override suspicious outlier flag
  static async overrideFlag(recordId: string, justification: string): Promise<NormalizedRecord> {
    if (this.isMock) {
      const records = getMockData<NormalizedRecord>('esg_records');
      const audit = getMockData<AuditLog>('esg_audit');
      const idx = records.findIndex(r => r.id === recordId);
      
      if (idx === -1) throw new Error('Record not found');
      
      const before = JSON.parse(JSON.stringify(records[idx]));
      
      // Resolve flags
      records[idx].suspicious_flags = records[idx].suspicious_flags.map(f => ({
        ...f,
        status: 'RESOLVED' as const,
        resolved_by: '11111111-1111-1111-1111-111111111111',
        resolved_at: new Date().toISOString(),
        resolution_note: justification
      }));
      
      records[idx].status = 'PENDING_APPROVAL';
      records[idx].analyst_notes = `Flag overridden: ${justification}`;
      
      saveMockData('esg_records', records);

      // Audit Log
      audit.push({
        id: `audit-${Math.floor(Math.random() * 10000)}`,
        timestamp: new Date().toISOString(),
        actor_id: '11111111-1111-1111-1111-111111111111',
        action_type: 'RECORD_OVERRIDE',
        target_entity: 'normalized_records',
        target_id: recordId,
        before_state: before,
        after_state: records[idx],
        justification,
        ip_address: '127.0.0.1'
      });
      saveMockData('esg_audit', audit);

      return records[idx];
    }

    const res = await fetch(`${BACKEND_URL}/records/${recordId}/override`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolution_note: justification })
    });
    if (!res.ok) throw new Error('Override request failed');
    return res.json();
  }

  // 7. Action: Manually edit value
  static async editRecord(recordId: string, value: number, justification: string): Promise<NormalizedRecord> {
    if (this.isMock) {
      const records = getMockData<NormalizedRecord>('esg_records');
      const audit = getMockData<AuditLog>('esg_audit');
      const idx = records.findIndex(r => r.id === recordId);
      
      if (idx === -1) throw new Error('Record not found');
      
      const before = JSON.parse(JSON.stringify(records[idx]));
      
      // Update values
      records[idx].normalized_value = value;
      records[idx].analyst_notes = justification;
      records[idx].status = 'PENDING_APPROVAL';
      
      // Recalculate co2e
      const co2eMultiplier = records[idx].metric_category === 'electricity' ? 0.000285 : records[idx].metric_category === 'natural_gas' ? 0.0053 : 0.01018;
      records[idx].calculated_co2e = value * co2eMultiplier;

      // Close flags
      records[idx].suspicious_flags = records[idx].suspicious_flags.map(f => ({
        ...f,
        status: 'RESOLVED' as const,
        resolved_by: '11111111-1111-1111-1111-111111111111',
        resolved_at: new Date().toISOString(),
        resolution_note: `Corrected value to ${value}. Notes: ${justification}`
      }));
      
      saveMockData('esg_records', records);

      // Audit Log
      audit.push({
        id: `audit-${Math.floor(Math.random() * 10000)}`,
        timestamp: new Date().toISOString(),
        actor_id: '11111111-1111-1111-1111-111111111111',
        action_type: 'RECORD_EDIT',
        target_entity: 'normalized_records',
        target_id: recordId,
        before_state: before,
        after_state: records[idx],
        justification,
        ip_address: '127.0.0.1'
      });
      saveMockData('esg_audit', audit);

      return records[idx];
    }

    const res = await fetch(`${BACKEND_URL}/records/${recordId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ normalized_value: value, analyst_notes: justification })
    });
    if (!res.ok) throw new Error('Editing record value failed');
    return res.json();
  }

  // 8. Action: Approve record
  static async approveRecord(recordId: string): Promise<NormalizedRecord> {
    if (this.isMock) {
      const records = getMockData<NormalizedRecord>('esg_records');
      const audit = getMockData<AuditLog>('esg_audit');
      const idx = records.findIndex(r => r.id === recordId);
      
      if (idx === -1) throw new Error('Record not found');
      if (records[idx].status === 'FLAGGED') throw new Error('Cannot approve record with unresolved outlier warnings');

      const before = JSON.parse(JSON.stringify(records[idx]));
      records[idx].status = 'APPROVED';
      
      saveMockData('esg_records', records);

      // Audit Log
      audit.push({
        id: `audit-${Math.floor(Math.random() * 10000)}`,
        timestamp: new Date().toISOString(),
        actor_id: '11111111-1111-1111-1111-111111111111',
        action_type: 'RECORD_APPROVE',
        target_entity: 'normalized_records',
        target_id: recordId,
        before_state: before,
        after_state: records[idx],
        justification: 'System: Record approved and committed to ledger.',
        ip_address: '127.0.0.1'
      });
      saveMockData('esg_audit', audit);

      return records[idx];
    }

    const res = await fetch(`${BACKEND_URL}/records/${recordId}/approve`, { method: 'POST' });
    if (!res.ok) throw new Error('Approval request failed');
    return res.json();
  }

  // 9. Action: Reject record
  static async rejectRecord(recordId: string, justification: string): Promise<NormalizedRecord> {
    if (this.isMock) {
      const records = getMockData<NormalizedRecord>('esg_records');
      const audit = getMockData<AuditLog>('esg_audit');
      const idx = records.findIndex(r => r.id === recordId);
      
      if (idx === -1) throw new Error('Record not found');

      const before = JSON.parse(JSON.stringify(records[idx]));
      records[idx].status = 'REJECTED';
      records[idx].analyst_notes = `Rejected: ${justification}`;
      
      saveMockData('esg_records', records);

      // Audit Log
      audit.push({
        id: `audit-${Math.floor(Math.random() * 10000)}`,
        timestamp: new Date().toISOString(),
        actor_id: '11111111-1111-1111-1111-111111111111',
        action_type: 'RECORD_REJECT',
        target_entity: 'normalized_records',
        target_id: recordId,
        before_state: before,
        after_state: records[idx],
        justification,
        ip_address: '127.0.0.1'
      });
      saveMockData('esg_audit', audit);

      return records[idx];
    }

    const res = await fetch(`${BACKEND_URL}/records/${recordId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ analyst_notes: justification })
    });
    if (!res.ok) throw new Error('Rejection request failed');
    return res.json();
  }

  // 10. Fetch complete Audit History
  static async getAuditHistory(): Promise<AuditLog[]> {
    if (this.isMock) {
      return getMockData<AuditLog>('esg_audit').sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    }
    // Fallback: endpoint is simulated locally for standard dashboard audit log display.
    return getMockData<AuditLog>('esg_audit').sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }
}

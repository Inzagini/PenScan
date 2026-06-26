import React, { useState, useEffect, useRef } from 'react';
import './App.css';

const API_BASE = window.location.hostname === 'localhost'
  ? 'http://localhost:3001'
  : '';  // Same origin when deployed on Daytona (backend serves frontend too)


function App() {
  // Test run state
  const [testRunId, setTestRunId] = useState(null);
  const [status, setStatus] = useState('idle'); // idle, deploying, running, analyzing, stopped, error
  const [errorReason, setErrorReason] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);

  // Configuration
  const [target, setTarget] = useState('dummy');
  const [targetMode, setTargetMode] = useState('dummy'); // 'dummy' | 'url'
  const [customTargetUrl, setCustomTargetUrl] = useState('');
  const [dockerImage, setDockerImage] = useState('');
  const [attackProfile, setAttackProfile] = useState('fuzz');
  const [intensity, setIntensity] = useState('low');

  // Live Metrics & Telemetry
  const [metrics, setMetrics] = useState({
    requests: 0,
    failures: 0,
    avgLatency: 0,
    peakLatency: 0
  });
  const [events, setEvents] = useState([]);
  const [aiReport, setAiReport] = useState(null);

  // Loading states
  const [actionLoading, setActionLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  // Polling ref to clear interval
  const pollingIntervalRef = useRef(null);
  const telemetryEndRef = useRef(null);

  // Auto-scroll telemetry log
  useEffect(() => {
    if (telemetryEndRef.current) {
      telemetryEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [events]);

  // Clean up polling on unmount
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
    };
  }, []);

  // Start Test Run
  const handleStartTest = async () => {
    setActionLoading(true);
    setErrorReason(null);
    setAiReport(null);
    setEvents([]);
    setMetrics({ requests: 0, failures: 0, avgLatency: 0, peakLatency: 0 });

    try {
      const payload = { target, attackProfile };
      if (targetMode === 'url' && customTargetUrl.trim()) {
        payload.targetUrl = customTargetUrl.trim();
      }

      const res = await fetch(`${API_BASE}/api/test/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        throw new Error(`Failed to create test run: ${res.statusText}`);
      }

      const data = await res.json();
      setTestRunId(data.testRunId);
      setStatus('running'); // attack starts immediately — no sandbox spin-up needed

      // Start polling telemetry
      startPolling(data.testRunId);
    } catch (err) {
      console.error(err);
      setStatus('error');
      setErrorReason(err.message || 'Failed to start sandbox sentinel.');
    } finally {
      setActionLoading(false);
    }
  };

  // Poll Telemetry Endpoint
  const startPolling = (runId) => {
    if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);

    pollingIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/test/${runId}/telemetry`);
        if (!res.ok) {
          throw new Error('Telemetry request failed');
        }

        const data = await res.json();
        
        setStatus(data.status);
        setPreviewUrl(data.previewUrl);
        setIntensity(data.intensity || 'low');
        setErrorReason(data.errorReason);

        setMetrics({
          requests: data.requests || 0,
          failures: data.failures || 0,
          avgLatency: data.avgLatency || 0,
          peakLatency: data.peakLatency || 0
        });

        if (data.events) {
          setEvents(data.events);
        }

        if (data.aiReport) {
          setAiReport(data.aiReport);
        }

        // If stopped or error, stop polling
        if (data.status === 'stopped' || data.status === 'error') {
          clearInterval(pollingIntervalRef.current);
        }
      } catch (err) {
        console.error('Polling error:', err);
      }
    }, 2000);
  };

  // Change Attack Intensity
  const handleIntensityChange = async (newIntensity) => {
    if (!testRunId) return;
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/test/${testRunId}/attack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intensity: newIntensity })
      });
      if (res.ok) {
        const data = await res.json();
        setIntensity(data.intensity);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  // Trigger Gemini AI Incident Analysis
  const handleTriggerAnalysis = async () => {
    if (!testRunId) return;
    setAiLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/test/${testRunId}/analyze`, {
        method: 'POST'
      });
      if (res.ok) {
        const report = await res.json();
        setAiReport(report);
      } else {
        throw new Error('AI analysis call failed');
      }
    } catch (err) {
      console.error(err);
      alert('AI Incident response generation failed.');
    } finally {
      setAiLoading(false);
    }
  };

  // Stop / Tear down Test Run
  const handleStopTest = async () => {
    if (!testRunId) return;
    setActionLoading(true);
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
    }

    try {
      const res = await fetch(`${API_BASE}/api/test/${testRunId}/stop`, {
        method: 'POST'
      });
      if (res.ok) {
        setStatus('stopped');
      }
    } catch (err) {
      console.error(err);
      setStatus('stopped'); // Fallback local reset
    } finally {
      setActionLoading(false);
    }
  };

  // Format timestamp for display
  const formatTime = (isoString) => {
    try {
      const d = new Date(isoString);
      return d.toTimeString().split(' ')[0];
    } catch {
      return '';
    }
  };

  // Status mapping UI elements
  const getStatusIndicator = () => {
    switch (status) {
      case 'running':
        return <span className="status-indicator"><span className="indicator-dot online"></span> ACTIVE SIMULATION</span>;
      case 'deploying':
        return <span className="status-indicator"><span className="indicator-dot loading"></span> DAYTONA SPINNING UP...</span>;
      case 'analyzing':
        return <span className="status-indicator"><span className="indicator-dot loading"></span> AI ANALYZING RUN...</span>;
      case 'stopped':
        return <span className="status-indicator"><span className="indicator-dot"></span> SIMULATION STOPPED</span>;
      case 'error':
        return <span className="status-indicator"><span className="indicator-dot offline"></span> PROVISIONING ERROR</span>;
      default:
        return <span className="status-indicator"><span className="indicator-dot"></span> LAB STANDBY</span>;
    }
  };

  // Take last 24 events for real-time SVG bar rendering
  const renderChartBars = () => {
    const last24 = events.slice(-24);
    if (last24.length === 0) {
      return <div className="chart-placeholder">Telemetry stream offline</div>;
    }

    const maxVal = Math.max(...last24.map(e => e.latency_ms), 100);

    return last24.map((event, index) => {
      const heightPercent = Math.min((event.latency_ms / maxVal) * 100, 100);
      const isError = event.status >= 500 || event.error;

      return (
        <div key={index} className="chart-bar-wrapper" title={`HTTP ${event.status} | Latency: ${event.latency_ms}ms`}>
          <div 
            className={`chart-bar ${isError ? 'error' : ''}`} 
            style={{ height: `${heightPercent}%` }}
          />
        </div>
      );
    });
  };

  return (
    <div className="dashboard-container scanline-overlay">
      
      {/* Header */}
      <header className="dashboard-header">
        <div className="brand-section">
          <div className="brand-logo">🛡️</div>
          <div className="brand-title">
            <h1>SANDBOX SENTINEL</h1>
            <p>Daytona Cloud Security & AI Lab</p>
          </div>
        </div>
        
        <div className="header-status">
          {getStatusIndicator()}
          <div className="status-indicator" style={{ display: previewUrl ? 'flex' : 'none' }}>
            <span className="indicator-dot online"></span>
            <a href={previewUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'none', fontWeight: 'bold' }}>
              TARGET LINK ↗
            </a>
          </div>
        </div>
      </header>

      {/* Main Grid Layout */}
      <main className="dashboard-grid">
        
        {/* LEFT PANEL: CONFIG & CONTROLS */}
        <section className="panel-left panel-card">
          <div className="card-header">
            <h2>⚙️ Simulation Control</h2>
          </div>
          
          <div className="card-body">

            {/* ── Target Mode Tabs ── */}
            <div className="form-group">
              <label>Target Configuration</label>
              <div className="target-mode-tabs">
                <button
                  className={`target-tab ${targetMode === 'dummy' ? 'active' : ''}`}
                  onClick={() => { setTargetMode('dummy'); setTarget('dummy'); }}
                  disabled={status === 'running' || status === 'analyzing'}
                >
                  🎯 Built-in Dummy App
                </button>
                <button
                  className={`target-tab ${targetMode === 'url' ? 'active' : ''}`}
                  onClick={() => { setTargetMode('url'); setTarget('custom'); }}
                  disabled={status === 'running' || status === 'analyzing'}
                >
                  🌐 Custom Target
                </button>
              </div>
            </div>

            {/* ── Dummy App Info ── */}
            {targetMode === 'dummy' && (
              <div className="target-info-card">
                <span className="target-info-icon">🏴</span>
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-main)' }}>Vulnerable Express App</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>Pre-deployed Daytona sandbox with intentional security flaws</div>
                </div>
              </div>
            )}

            {/* ── Custom Target Inputs ── */}
            {targetMode === 'url' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Target URL <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                  <input
                    className="form-input"
                    type="url"
                    placeholder="https://your-app.example.com"
                    value={customTargetUrl}
                    onChange={(e) => setCustomTargetUrl(e.target.value)}
                    disabled={status === 'running' || status === 'analyzing'}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Docker Image <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>(optional, for reference)</span></label>
                  <input
                    className="form-input"
                    type="text"
                    placeholder="e.g. nginx:latest or myrepo/myapp:v1"
                    value={dockerImage}
                    onChange={(e) => setDockerImage(e.target.value)}
                    disabled={status === 'running' || status === 'analyzing'}
                  />
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', padding: '0.4rem 0.5rem', background: 'rgba(139,92,246,0.07)', borderRadius: '4px', border: '1px solid rgba(139,92,246,0.2)' }}>
                  ℹ️ The pentester will fire requests directly at the URL above. Make sure it's publicly reachable.
                </div>
              </div>
            )}

            {/* ── Attack Vector Profile ── */}
            <div className="form-group">
              <label>Attack Vector Profile</label>
              <select 
                className="form-select" 
                value={attackProfile} 
                onChange={(e) => setAttackProfile(e.target.value)}
                disabled={status === 'running' || status === 'analyzing'}
              >
                <option value="fuzz">API Route Fuzzing &amp; Payload Injection</option>
                <option value="stress">Latency Stress &amp; Request Flooding</option>
                <option value="basic">Basic Load / Smoke Test</option>
              </select>
            </div>

            {/* ── Launch / Stop Actions ── */}
            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {status === 'idle' || status === 'stopped' || status === 'error' ? (
                <button 
                  className="btn btn-primary" 
                  onClick={handleStartTest} 
                  disabled={actionLoading || (targetMode === 'url' && !customTargetUrl.trim())}
                >
                  {actionLoading ? 'Initializing...' : 'Launch Simulation'}
                </button>
              ) : (
                <button 
                  className="btn btn-danger" 
                  onClick={handleStopTest} 
                  disabled={actionLoading}
                >
                  Stop Run
                </button>
              )}

              {(status === 'running' || status === 'stopped') && (
                <button 
                  className="btn btn-secondary" 
                  onClick={handleTriggerAnalysis}
                  disabled={aiLoading || actionLoading}
                  style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
                >
                  {aiLoading ? 'Generative Audit...' : 'AI Incident Analysis'}
                </button>
              )}
            </div>

            {status === 'error' && errorReason && (
              <div style={{ padding: '0.75rem', backgroundColor: 'rgba(244, 63, 94, 0.1)', border: '1px solid var(--border-danger)', borderRadius: '6px', fontSize: '0.8rem', color: 'var(--color-danger)' }}>
                <strong>Launch Failure:</strong><br />
                {errorReason}
              </div>
            )}
          </div>
        </section>

        {/* CENTER PANEL: TELEMETRY STREAM & METRICS */}
        <section className="panel-center panel-card">
          <div className="card-header">
            <h2>📊 Real-Time SOC Telemetry</h2>
            {status === 'running' && <span className="status-indicator" style={{ background: 'rgba(16, 185, 129, 0.1)', color: 'var(--color-success)', borderColor: 'rgba(16,185,129,0.2)' }}>● STREAMING</span>}
          </div>

          <div className="card-body">
            {/* Metrics cards */}
            <div className="metrics-row">
              <div className="metric-card">
                <span className="metric-label">Total Requests</span>
                <span className="metric-value cyan">{metrics.requests}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Failures</span>
                <span className="metric-value rose">{metrics.failures}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Avg Latency</span>
                <span className="metric-value violet">{metrics.avgLatency}ms</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Peak Latency</span>
                <span className="metric-value amber">{metrics.peakLatency}ms</span>
              </div>
            </div>

            {/* Real-time chart visualization */}
            <div className="chart-container">
              {renderChartBars()}
            </div>

            {/* Live Log Stream */}
            <div className="telemetry-container">
              <div className="telemetry-header">
                <span className="metric-label">Live Traffic Log</span>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Capped at last 100 rows</span>
              </div>

              <div className="telemetry-stream">
                {events.length === 0 ? (
                  <div className="empty-state">
                    <span className="empty-state-icon">📡</span>
                    <span className="empty-state-text">Telemetry stream inactive. Launch simulation to start receiving container request logs.</span>
                  </div>
                ) : (
                  events.map((event, index) => {
                    const isError = event.status >= 500 || event.error;
                    const statusClass = (event.status >= 400 && event.status < 500)
                      ? 'ok'
                      : (event.status < 300 ? 'ok' : (event.status < 400 ? 'warn' : 'error'));
                    
                    return (
                      <div key={index} className="telemetry-row">
                        <span className="tel-time">{formatTime(event.timestamp)}</span>
                        <span className="tel-method">{event.method}</span>
                        <span className="tel-route">{event.route}</span>
                        <span className={`tel-status ${statusClass}`}>HTTP {event.status}</span>
                        <span className="tel-latency">{event.latency_ms}ms</span>
                        <span className="tel-error" title={event.error || ''}>{event.error ? `[${event.error}]` : ''}</span>
                      </div>
                    );
                  })
                )}
                <div ref={telemetryEndRef} />
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: AI INCIDENT REPORT */}
        <section className="panel-right panel-card">
          <div className="card-header">
            <h2>🧠 AI Incident Response</h2>
          </div>

          <div className="card-body">
            {aiLoading ? (
              <div className="empty-state">
                <div className="loading-spinner" style={{ width: '2.5rem', height: '2.5rem' }}></div>
                <div className="empty-state-text" style={{ marginTop: '1rem', fontWeight: 600 }}>
                  Retrieving live sandbox container logs...
                </div>
                <div className="empty-state-text" style={{ fontSize: '0.75rem' }}>
                  Invoking Gemini 2.5 Flash cognitive engine to perform security forensics and vulnerability correlation.
                </div>
              </div>
            ) : aiReport ? (
              <div className="ai-report">
                <div className={`severity-banner ${aiReport.severity?.toLowerCase() || 'medium'}`}>
                  <span>Incident Severity</span>
                  <span>{aiReport.severity || 'UNKNOWN'}</span>
                </div>

                <div className="form-group">
                  <label>Executive Summary</label>
                  <p style={{ fontSize: '0.8rem', lineHeight: '1.4', color: 'var(--text-main)' }}>
                    {aiReport.summary}
                  </p>
                </div>

                <div className="form-group">
                  <label>Root Cause Analysis</label>
                  <p style={{ fontSize: '0.8rem', lineHeight: '1.4', color: 'var(--text-muted)' }}>
                    {aiReport.rootCause}
                  </p>
                </div>

                <div className="form-group">
                  <label>Vulnerabilities Found</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {aiReport.vulnerabilities?.map((vuln, index) => (
                      <div key={index} className="vuln-item">
                        <span className="vuln-title">⚠️ {vuln.name}</span>
                        <span className="vuln-desc">{vuln.description}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="form-group">
                  <label>Recommended Fixes</label>
                  <div className="recs-list">
                    {aiReport.recommendations?.map((rec, index) => (
                      <div key={index} className="rec-item">
                        <span className="rec-bullet">✓</span>
                        <span>{rec}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="empty-state">
                <span className="empty-state-icon">🤖</span>
                <span className="empty-state-text">No report generated. Launch simulation, allow some attacks to run, and click "AI Incident Analysis" to perform generative forensics.</span>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;

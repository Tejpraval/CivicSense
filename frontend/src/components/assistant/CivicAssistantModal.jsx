import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { assistantService } from '../../services/assistantService';
import { agentActionService } from '../../services/agentActionService';
import LoadingSpinner from '../common/LoadingSpinner';
import ErrorAlert from '../common/ErrorAlert';
import Button from '../common/Button';
import {
  Sparkles,
  Send,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Briefcase,
  FileText,
  UserCheck,
  X,
  ChevronRight,
  RefreshCw,
  PlayCircle
} from 'lucide-react';

export default function CivicAssistantModal({ isOpen, onClose }) {
  const { user } = useAuth();
  const role = user?.role || 'citizen';
  const isOfficer = ['supervisor', 'authority', 'admin'].includes(role);

  // Active tab for officers: 'chat' or 'actions'
  const [activeTab, setActiveTab] = useState('chat');

  // Chat state
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [quickPrompts, setQuickPrompts] = useState([]);
  const messagesEndRef = useRef(null);

  // Action proposals state (Phase D)
  const [proposals, setProposals] = useState([]);
  const [loadingProposals, setLoadingProposals] = useState(false);
  const [proposalActionLoading, setProposalActionLoading] = useState(null);
  const [proposalError, setProposalError] = useState(null);
  const [proposalSuccess, setProposalSuccess] = useState(null);

  // Autonomous Triage State (CivicOps Agent)
  const [triageStatus, setTriageStatus] = useState(null);
  const [loadingTriage, setLoadingTriage] = useState(false);
  const [triageSummary, setTriageSummary] = useState(null);

  // Active sub-tab under actions: 'proposals' or 'manual_review'
  const [actionSubTab, setActionSubTab] = useState('proposals');

  // Manual Review Queue State
  const [manualReviewQueue, setManualReviewQueue] = useState({ reports: [], total: 0, page: 1, pages: 1, limit: 10, department: '' });
  const [loadingManualReview, setLoadingManualReview] = useState(false);
  const [manualReviewError, setManualReviewError] = useState(null);

  // New action proposal form modal state
  const [showNewProposalForm, setShowNewProposalForm] = useState(false);
  const [newProposalData, setNewProposalData] = useState({
    actionType: 'assign_worker',
    targetEntityType: 'Incident',
    targetEntityId: '',
    reasoning: '',
    workerId: '',
    instructions: '',
    escalationReason: '',
    reworkNotes: ''
  });

  // Load quick prompts on mount
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    assistantService
      .getQuickPrompts()
      .then((res) => {
        if (mounted && res?.data?.prompts) {
          setQuickPrompts(res.data.prompts);
        }
      })
      .catch(() => {
        // Fallback quick prompts
        if (mounted) {
          setQuickPrompts(
            isOfficer
              ? [
                  'Summarize active department backlog and overdue work',
                  'Identify pending verification tasks awaiting review',
                  'Propose next steps for high priority unresolved incidents'
                ]
              : [
                  'What is the current status of my reports?',
                  'How does the repair verification process work?',
                  'How do I report a recurring defect or request reopening?'
                ]
          );
        }
      });

    // Initialize greeting message if empty
    if (messages.length === 0) {
      setMessages([
        {
          id: 'welcome_1',
          sender: 'assistant',
          reply: isOfficer
            ? `Welcome to CivicOps Operations Assistant. I provide permission-scoped operational synthesis, overdue task identification, and controlled action preparation.`
            : `Welcome to CivicSense Citizen Assistant! I can help you check your report status, explain municipal verification, and guide you through reporting civic issues.`,
          verifiedFacts: [
            `Session authenticated as ${user?.name || 'Citizen'} (${role})`,
            'All responses are grounded directly in authoritative municipal database records.'
          ],
          recommendations: isOfficer
            ? ['Check pending verification queue or review active action blueprints.']
            : ['You can track verified photo evidence for your submissions at any time.'],
          timestamp: new Date().toISOString()
        }
      ]);
    }

    if (isOfficer && activeTab === 'actions') {
      loadProposals();
      loadTriageStatus();
      loadManualReviewQueue(1);
    }

    return () => {
      mounted = false;
    };
  }, [isOpen, isOfficer, role, activeTab]);

  // Keyboard accessibility: Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Scroll to bottom when messages update
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loadingChat]);

  // Load action proposals
  const loadProposals = async () => {
    setLoadingProposals(true);
    setProposalError(null);
    try {
      const res = await agentActionService.listProposals();
      const items = Array.isArray(res?.data) ? res.data : (res?.data?.proposals || []);
      setProposals(items);
    } catch (err) {
      setProposalError(err.message || 'Failed to load action proposals');
    } finally {
      setLoadingProposals(false);
    }
  };

  // Load autonomous triage queue status
  const loadTriageStatus = async () => {
    try {
      const res = await agentActionService.getTriageStatus();
      if (res?.data) {
        setTriageStatus(res.data);
      }
    } catch (err) {
      // Non-blocking status fetch
    }
  };

  // Load manual review queue reports
  const loadManualReviewQueue = async (page = 1) => {
    setLoadingManualReview(true);
    setManualReviewError(null);
    try {
      const res = await agentActionService.getManualReviewQueue({ page, limit: 10 });
      if (res?.data) {
        setManualReviewQueue(res.data);
      }
    } catch (err) {
      setManualReviewError(err.message || 'Failed to load manual review queue');
    } finally {
      setLoadingManualReview(false);
    }
  };

  // Trigger bounded manual triage run
  const handleTriggerTriage = async () => {
    setLoadingTriage(true);
    setProposalError(null);
    setProposalSuccess(null);
    try {
      const res = await agentActionService.triggerTriageRun({ batchSize: 20 });
      const data = res?.data || {};
      setTriageSummary(data);
      setProposalSuccess(
        `Triage cycle completed: ${data.scanned ?? 0} scanned, ${data.proposedNewIncidents ?? 0} new incident(s), ${data.proposedLinks ?? 0} link(s) proposed, ${data.ambiguous ?? 0} flagged for review.`
      );
      await Promise.all([loadProposals(), loadTriageStatus(), loadManualReviewQueue(manualReviewQueue.page || 1)]);
    } catch (err) {
      setProposalError(err.message || 'Failed to execute autonomous triage cycle');
    } finally {
      setLoadingTriage(false);
    }
  };

  // Send message
  const handleSendMessage = async (textToSend) => {
    const query = textToSend || inputText;
    if (!query || !query.trim() || loadingChat) return;

    const userMsg = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text: query.trim(),
      timestamp: new Date().toISOString()
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setLoadingChat(true);
    setChatError(null);

    try {
      const history = messages
        .filter((m) => m.sender === 'user' || m.reply)
        .slice(-6)
        .map((m) => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          content: m.text || m.reply
        }));

      const response = await assistantService.chat({
        message: query.trim(),
        conversationHistory: history
      });

      const assistantMsg = {
        id: `asst_${Date.now()}`,
        sender: 'assistant',
        reply: response?.reply || 'Information retrieved based on municipal records.',
        verifiedFacts: response?.verifiedFacts || [],
        recommendations: response?.recommendations || [],
        actionSuggestions: response?.actionSuggestions || [],
        timestamp: response?.timestamp || new Date().toISOString()
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setChatError(err.message || 'Failed to contact assistant service. Please retry.');
    } finally {
      setLoadingChat(false);
    }
  };

  // Review proposal (approve or reject)
  const handleReviewProposal = async (proposalId, decision) => {
    setProposalActionLoading(proposalId);
    setProposalError(null);
    setProposalSuccess(null);
    try {
      await agentActionService.reviewProposal(proposalId, {
        decision,
        notes: `Review decided as ${decision} by ${user?.name || 'Supervisor'}`
      });
      setProposalSuccess(`Proposal successfully marked as ${decision}.`);
      await loadProposals();
    } catch (err) {
      setProposalError(err.message || `Failed to ${decision} proposal`);
    } finally {
      setProposalActionLoading(null);
    }
  };

  // Execute approved action
  const handleExecuteProposal = async (proposalId) => {
    if (!window.confirm('Are you sure you want to execute this approved municipal action?')) {
      return;
    }

    setProposalActionLoading(proposalId);
    setProposalError(null);
    setProposalSuccess(null);
    try {
      const res = await agentActionService.executeAction(proposalId, {
        idempotencyKey: `exec_${proposalId}_${Date.now()}`
      });
      setProposalSuccess(res?.message || 'Action executed successfully and recorded in audit log.');
      await loadProposals();
    } catch (err) {
      setProposalError(err.message || 'Failed to execute approved action');
    } finally {
      setProposalActionLoading(null);
    }
  };

  // Create new action proposal
  const handleCreateProposal = async (e) => {
    e.preventDefault();
    setProposalError(null);
    setProposalSuccess(null);

    const payload = {};
    if (newProposalData.actionType === 'assign_worker') {
      payload.workerId = newProposalData.workerId.trim();
      payload.instructions = newProposalData.instructions.trim();
    } else if (newProposalData.actionType === 'escalate_issue') {
      payload.escalationReason = newProposalData.escalationReason.trim();
    } else if (newProposalData.actionType === 'request_rework') {
      payload.reworkNotes = newProposalData.reworkNotes.trim();
    }

    try {
      await agentActionService.proposeAction({
        actionType: newProposalData.actionType,
        targetEntity: {
          entityType: newProposalData.targetEntityType,
          entityId: newProposalData.targetEntityId.trim()
        },
        proposedPayload: payload,
        reasoning: newProposalData.reasoning.trim()
      });
      setProposalSuccess('Action proposal blueprint created successfully and queued for review.');
      setShowNewProposalForm(false);
      setNewProposalData({
        actionType: 'assign_worker',
        targetEntityType: 'Incident',
        targetEntityId: '',
        reasoning: '',
        workerId: '',
        instructions: '',
        escalationReason: '',
        reworkNotes: ''
      });
      await loadProposals();
    } catch (err) {
      setProposalError(err.message || 'Failed to create action proposal');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem'
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '95vw',
          maxWidth: '1160px',
          height: '90vh',
          maxHeight: '880px',
          backgroundColor: '#ffffff',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--color-border)',
          boxSizing: 'border-box'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'var(--color-surface)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Sparkles size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0 }}>
                  CivicSense Assistant
                </h2>
                <span
                  className="badge badge-primary"
                  style={{ fontSize: '0.7rem', padding: '0.15rem 0.5rem' }}
                >
                  {isOfficer ? 'CivicOps Officer Edition' : 'Citizen Guidance'}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                Authoritative, permission-scoped assistance grounded in live municipal records.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-text-muted)',
              padding: '0.35rem',
              borderRadius: 'var(--radius-sm)'
            }}
            aria-label="Close Assistant"
          >
            <X size={20} />
          </button>
        </div>

        {/* Officer Tab Navigation */}
        {isOfficer && (
          <div
            style={{
              display: 'flex',
              borderBottom: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface-muted)'
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              style={{
                flex: 1,
                padding: '0.65rem 1rem',
                border: 'none',
                background: activeTab === 'chat' ? '#ffffff' : 'transparent',
                fontWeight: 700,
                fontSize: 'var(--font-size-xs)',
                color: activeTab === 'chat' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                borderBottom: activeTab === 'chat' ? '2px solid var(--color-primary)' : 'none',
                cursor: 'pointer'
              }}
            >
              Operations Assistant Chat
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('actions');
                loadProposals();
              }}
              style={{
                flex: 1,
                padding: '0.65rem 1rem',
                border: 'none',
                background: activeTab === 'actions' ? '#ffffff' : 'transparent',
                fontWeight: 700,
                fontSize: 'var(--font-size-xs)',
                color: activeTab === 'actions' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                borderBottom: activeTab === 'actions' ? '2px solid var(--color-primary)' : 'none',
                cursor: 'pointer'
              }}
            >
              Controlled Action Blueprints (Phase D)
            </button>
          </div>
        )}

        {/* Tab 1: Assistant Chat */}
        {activeTab === 'chat' && (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
            {/* Messages Scroll Area */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem',
                backgroundColor: '#f8fafc'
              }}
            >
              {chatError && (
                <ErrorAlert message={chatError} onDismiss={() => setChatError(null)} />
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: m.sender === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '88%',
                    alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
                    minWidth: 0,
                    boxSizing: 'border-box'
                  }}
                >
                  {/* Bubble */}
                  <div
                    style={{
                      padding: '0.85rem 1.15rem',
                      borderRadius:
                        m.sender === 'user'
                          ? '16px 16px 2px 16px'
                          : '16px 16px 16px 2px',
                      backgroundColor:
                        m.sender === 'user' ? 'var(--color-primary)' : '#ffffff',
                      color:
                        m.sender === 'user'
                          ? 'var(--color-text-inverse)'
                          : 'var(--color-text-primary)',
                      border:
                        m.sender === 'user' ? 'none' : '1px solid var(--color-border)',
                      boxShadow: 'var(--shadow-sm)',
                      fontSize: 'var(--font-size-sm)',
                      lineHeight: 1.5,
                      wordBreak: 'break-word',
                      overflowWrap: 'break-word',
                      maxWidth: '100%',
                      boxSizing: 'border-box'
                    }}
                  >
                    {m.sender === 'user' ? (
                      <div>{m.text}</div>
                    ) : (
                      <div>
                        <div style={{ marginBottom: m.verifiedFacts?.length ? '0.75rem' : '0' }}>
                          {m.reply}
                        </div>

                        {/* Grounded Recorded Facts Box */}
                        {m.verifiedFacts && m.verifiedFacts.length > 0 && (
                          <div
                            style={{
                              marginTop: '0.75rem',
                              padding: '0.65rem 0.85rem',
                              backgroundColor: 'rgba(5, 150, 105, 0.08)',
                              borderLeft: '3px solid var(--color-success)',
                              borderRadius: '4px',
                              fontSize: 'var(--font-size-xs)'
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                color: 'var(--color-success)',
                                fontWeight: 700,
                                marginBottom: '0.35rem'
                              }}
                            >
                              <ShieldCheck size={14} />
                              <span>Recorded Municipal Facts:</span>
                            </div>
                            <ul style={{ margin: 0, paddingLeft: '1.15rem', color: 'var(--color-text-secondary)' }}>
                              {m.verifiedFacts.map((fact, idx) => (
                                <li key={idx} style={{ marginBottom: '0.2rem' }}>
                                  {fact}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Recommendations Box */}
                        {m.recommendations && m.recommendations.length > 0 && (
                          <div
                            style={{
                              marginTop: '0.65rem',
                              padding: '0.65rem 0.85rem',
                              backgroundColor: 'rgba(30, 64, 175, 0.06)',
                              borderLeft: '3px solid var(--color-primary)',
                              borderRadius: '4px',
                              fontSize: 'var(--font-size-xs)'
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                color: 'var(--color-primary)',
                                fontWeight: 700,
                                marginBottom: '0.35rem'
                              }}
                            >
                              <Sparkles size={14} />
                              <span>Recommended Next Steps:</span>
                            </div>
                            <ul style={{ margin: 0, paddingLeft: '1.15rem', color: 'var(--color-text-secondary)' }}>
                              {m.recommendations.map((rec, idx) => (
                                <li key={idx} style={{ marginBottom: '0.2rem' }}>
                                  {rec}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Suggested Officer Action Buttons */}
                        {isOfficer && m.actionSuggestions && m.actionSuggestions.length > 0 && (
                          <div
                            style={{
                              marginTop: '0.75rem',
                              display: 'flex',
                              gap: '0.5rem',
                              flexWrap: 'wrap'
                            }}
                          >
                            {m.actionSuggestions.map((action, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setActiveTab('actions');
                                  setShowNewProposalForm(true);
                                  if (action.actionType) {
                                    setNewProposalData((prev) => ({
                                      ...prev,
                                      actionType: action.actionType,
                                      targetEntityId: action.targetEntityId || ''
                                    }));
                                  }
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.35rem',
                                  padding: '0.35rem 0.65rem',
                                  backgroundColor: '#ffffff',
                                  border: '1px solid var(--color-primary)',
                                  color: 'var(--color-primary)',
                                  borderRadius: 'var(--radius-sm)',
                                  fontSize: 'var(--font-size-xs)',
                                  fontWeight: 600,
                                  cursor: 'pointer'
                                }}
                              >
                                <PlayCircle size={13} />
                                <span>{action.label || 'Prepare Action Blueprint'}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Timestamp */}
                  <span
                    style={{
                      fontSize: '0.65rem',
                      color: 'var(--color-text-muted)',
                      marginTop: '0.25rem',
                      padding: '0 0.25rem'
                    }}
                  >
                    {new Date(m.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </span>
                </div>
              ))}

              {loadingChat && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.75rem 1rem',
                    backgroundColor: '#ffffff',
                    borderRadius: '16px 16px 16px 2px',
                    border: '1px solid var(--color-border)',
                    maxWidth: '280px',
                    boxShadow: 'var(--shadow-sm)'
                  }}
                >
                  <LoadingSpinner size="sm" />
                  <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                    Verifying facts & synthesizing records...
                  </span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Prompt Starters */}
            {quickPrompts.length > 0 && (
              <div
                style={{
                  padding: '0.65rem 1.25rem',
                  backgroundColor: '#ffffff',
                  borderTop: '1px solid var(--color-border)',
                  display: 'flex',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  maxHeight: '110px',
                  overflowY: 'auto',
                  scrollbarWidth: 'thin',
                  boxSizing: 'border-box'
                }}
              >
                {quickPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(prompt)}
                    disabled={loadingChat}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.3rem 0.75rem',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid var(--color-border)',
                      backgroundColor: 'var(--color-surface-muted)',
                      fontSize: 'var(--font-size-xs)',
                      color: 'var(--color-text-secondary)',
                      cursor: 'pointer',
                      flexShrink: 0,
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>{prompt}</span>
                    <ChevronRight size={12} />
                  </button>
                ))}
              </div>
            )}

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              style={{
                padding: '0.85rem 1.25rem',
                borderTop: '1px solid var(--color-border)',
                backgroundColor: '#ffffff',
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'center',
                flexShrink: 0,
                boxSizing: 'border-box'
              }}
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  isOfficer
                    ? 'Ask about department workload, overdue incidents, or actions...'
                    : 'Ask about your civic report status, repair timelines, or next steps...'
                }
                disabled={loadingChat}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '0.65rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--font-size-sm)',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              <Button
                type="submit"
                variant="primary"
                disabled={!inputText.trim() || loadingChat}
                icon={Send}
                style={{ flexShrink: 0 }}
              >
                Send
              </Button>
            </form>
          </div>
        )}

        {/* Tab 2: Controlled Action Blueprints (Phase D) */}
        {activeTab === 'actions' && isOfficer && (
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '1.25rem',
              backgroundColor: '#f8fafc',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}
          >
            {/* Header Toolbar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                backgroundColor: '#ffffff',
                padding: '1rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)'
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                  Controlled Action Proposals
                </h3>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                  All model proposals require explicit officer confirmation before execution.
                </span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Button
                  variant="outline"
                  size="sm"
                  icon={RefreshCw}
                  onClick={() => {
                    loadProposals();
                    loadTriageStatus();
                    loadManualReviewQueue(manualReviewQueue.page || 1);
                  }}
                  disabled={loadingProposals || loadingTriage || loadingManualReview}
                >
                  Refresh
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setShowNewProposalForm(!showNewProposalForm)}
                >
                  {showNewProposalForm ? 'Cancel Proposal' : '+ New Proposal'}
                </Button>
              </div>
            </div>

            {/* Autonomous Triage Operations Control Banner */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem',
                padding: '1rem',
                backgroundColor: '#f8fafc',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(37, 99, 235, 0.1)',
                    color: 'var(--color-primary)'
                  }}
                >
                  <Sparkles size={20} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>CivicOps Autonomous Triage Agent</span>
                    <span
                      className="badge"
                      style={{
                        backgroundColor: (triageStatus?.untriagedReportsCount || 0) > 0 ? '#fef3c7' : '#ecfdf5',
                        color: (triageStatus?.untriagedReportsCount || 0) > 0 ? '#b45309' : '#047857',
                        fontSize: '0.7rem',
                        fontWeight: 700
                      }}
                    >
                      {triageStatus?.untriagedReportsCount ?? '...'} Untriaged Reports
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    Policy v{triageStatus?.policyVersion || '1.0.0'} · Duplicate Threshold: ≥ 75% (&lt;100m) · Novel: &lt; 50%
                  </div>
                </div>
              </div>

              {['supervisor', 'admin'].includes(role) && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={PlayCircle}
                  onClick={handleTriggerTriage}
                  disabled={loadingTriage || loadingProposals}
                >
                  {loadingTriage ? 'Running Triage...' : 'Run Autonomous Triage'}
                </Button>
              )}
            </div>

            {triageSummary && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.75rem',
                  color: '#166534'
                }}
              >
                <strong>Triage Cycle Summary:</strong> Scanned {triageSummary.scanned} report(s) · Generated {triageSummary.proposedNewIncidents} new incident proposal(s) · Generated {triageSummary.proposedLinks} report link proposal(s) · {triageSummary.ambiguous} flagged for manual review · {triageSummary.skipped} skipped · {triageSummary.failed} failed.
              </div>
            )}

            {proposalError && (
              <ErrorAlert message={proposalError} onDismiss={() => setProposalError(null)} />
            )}

            {proposalSuccess && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: 'var(--color-success-bg)',
                  border: '1px solid var(--color-success-border)',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--color-success)',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600
                }}
              >
                ✓ {proposalSuccess}
              </div>
            )}

            {/* Action Sub-Tabs Navigation */}
            <div
              style={{
                display: 'flex',
                gap: '0.5rem',
                borderBottom: '1px solid var(--color-border)',
                paddingBottom: '0.5rem',
                marginTop: '0.25rem'
              }}
            >
              <button
                type="button"
                onClick={() => setActionSubTab('proposals')}
                style={{
                  padding: '0.4rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: actionSubTab === 'proposals' ? 'var(--color-primary)' : '#f1f5f9',
                  color: actionSubTab === 'proposals' ? '#ffffff' : 'var(--color-text-secondary)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer'
                }}
              >
                Action Proposals ({proposals.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionSubTab('manual_review');
                  loadManualReviewQueue(1);
                }}
                style={{
                  padding: '0.4rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: actionSubTab === 'manual_review' ? 'var(--color-primary)' : '#f1f5f9',
                  color: actionSubTab === 'manual_review' ? '#ffffff' : 'var(--color-text-secondary)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                Manual Review Queue
                {(triageStatus?.manualReviewReportsCount !== undefined
                  ? triageStatus.manualReviewReportsCount
                  : manualReviewQueue.total) > 0 && (
                  <span
                    style={{
                      backgroundColor: actionSubTab === 'manual_review' ? 'rgba(255,255,255,0.25)' : '#fef3c7',
                      color: actionSubTab === 'manual_review' ? '#ffffff' : '#b45309',
                      padding: '0.1rem 0.45rem',
                      borderRadius: '9999px',
                      fontSize: '0.7rem'
                    }}
                  >
                    {triageStatus?.manualReviewReportsCount ?? manualReviewQueue.total}
                  </span>
                )}
              </button>
            </div>

            {actionSubTab === 'proposals' && (
              <>
            {/* Create Proposal Form Drawer */}
            {showNewProposalForm && (
              <form
                onSubmit={handleCreateProposal}
                className="card"
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#ffffff',
                  border: '2px solid var(--color-primary-border)',
                  borderRadius: 'var(--radius-md)'
                }}
              >
                <h4 style={{ margin: '0 0 1rem 0', fontSize: '0.95rem', fontWeight: 700 }}>
                  Draft New Action Proposal Blueprint
                </h4>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '1rem',
                    marginBottom: '1rem'
                  }}
                >
                  <div>
                    <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                      Action Type:
                    </label>
                    <select
                      value={newProposalData.actionType}
                      onChange={(e) =>
                        setNewProposalData({ ...newProposalData, actionType: e.target.value })
                      }
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--color-border)',
                        fontSize: 'var(--font-size-xs)'
                      }}
                    >
                      <option value="assign_worker">Assign Worker</option>
                      <option value="escalate_issue">Escalate Issue</option>
                      <option value="request_rework">Request Rework</option>
                      <option value="send_notification">Send Notification</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                      Target Entity ID (Incident ObjectId):
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 64b8a1c92f..."
                      value={newProposalData.targetEntityId}
                      onChange={(e) =>
                        setNewProposalData({ ...newProposalData, targetEntityId: e.target.value })
                      }
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--color-border)',
                        fontSize: 'var(--font-size-xs)'
                      }}
                    />
                  </div>
                </div>

                {newProposalData.actionType === 'assign_worker' && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 2fr',
                      gap: '1rem',
                      marginBottom: '1rem'
                    }}
                  >
                    <div>
                      <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                        Worker ObjectId:
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. 64b8a1..."
                        value={newProposalData.workerId}
                        onChange={(e) =>
                          setNewProposalData({ ...newProposalData, workerId: e.target.value })
                        }
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--color-border)',
                          fontSize: 'var(--font-size-xs)'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                        Work Instructions:
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Fill potholes and compact surface immediately"
                        value={newProposalData.instructions}
                        onChange={(e) =>
                          setNewProposalData({
                            ...newProposalData,
                            instructions: e.target.value
                          })
                        }
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--color-border)',
                          fontSize: 'var(--font-size-xs)'
                        }}
                      />
                    </div>
                  </div>
                )}

                {newProposalData.actionType === 'escalate_issue' && (
                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                      Escalation Reason:
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Overdue by 72 hours, high pedestrian hazard"
                      value={newProposalData.escalationReason}
                      onChange={(e) =>
                        setNewProposalData({
                          ...newProposalData,
                          escalationReason: e.target.value
                        })
                      }
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--color-border)',
                        fontSize: 'var(--font-size-xs)'
                      }}
                    />
                  </div>
                )}

                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                    Operational Reasoning:
                  </label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Explain why this action is warranted based on current records..."
                    value={newProposalData.reasoning}
                    onChange={(e) =>
                      setNewProposalData({ ...newProposalData, reasoning: e.target.value })
                    }
                    style={{
                      width: '100%',
                      padding: '0.5rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--color-border)',
                      fontSize: 'var(--font-size-xs)'
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowNewProposalForm(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Submit Proposal Blueprint
                  </Button>
                </div>
              </form>
            )}

            {/* List of Action Proposals */}
            {loadingProposals ? (
              <div style={{ padding: '3rem 0', textAlign: 'center' }}>
                <LoadingSpinner size="md" />
                <div style={{ marginTop: '0.5rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                  Loading action proposals...
                </div>
              </div>
            ) : proposals.length === 0 ? (
              <div
                style={{
                  padding: '3rem 1rem',
                  textAlign: 'center',
                  backgroundColor: '#ffffff',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)'
                }}
              >
                <Briefcase size={28} style={{ color: 'var(--color-text-muted)', margin: '0 auto 0.5rem auto' }} />
                <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '0.95rem' }}>No Active Action Proposals</h4>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                  Use the Assistant Chat to prepare actions or create a proposal blueprint above.
                </p>
              </div>
            ) : (
              proposals.map((p) => {
                const isPending = p.status === 'pending_approval';
                const isApproved = p.status === 'approved';
                const isExecuted = p.status === 'executed';
                const isRejected = p.status === 'rejected';

                return (
                  <div
                    key={p._id}
                    className="card"
                    style={{
                      padding: '1.25rem',
                      backgroundColor: '#ffffff',
                      borderLeft: `4px solid ${
                        isExecuted
                          ? 'var(--color-success)'
                          : isApproved
                          ? 'var(--color-primary)'
                          : isRejected
                          ? 'var(--color-danger)'
                          : 'var(--color-warning)'
                      }`,
                      borderRadius: 'var(--radius-md)'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        marginBottom: '0.75rem'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'var(--color-surface-muted)',
                              color: 'var(--color-text-primary)',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              letterSpacing: '0.02em',
                              userSelect: 'none'
                            }}
                            title="Action Type"
                          >
                            ACTION: {p.actionType.toUpperCase().replace('_', ' ')}
                          </span>
                          {p.origin === 'autonomous_agent' && (
                            <span
                              className="badge"
                              style={{
                                backgroundColor: '#eff6ff',
                                color: '#1d4ed8',
                                border: '1px solid #bfdbfe',
                                fontSize: '0.65rem',
                                fontWeight: 700
                              }}
                            >
                              🤖 AI RECOMMENDATION (APPROVAL REQUIRED)
                            </span>
                          )}
                          {p.origin === 'follow_up_remediation' && (
                            <span
                              className="badge"
                              style={{
                                backgroundColor: '#fef2f2',
                                color: '#b91c1c',
                                border: '1px solid #fecaca',
                                fontSize: '0.65rem',
                                fontWeight: 700
                              }}
                            >
                              ⚡ OVERDUE REMEDIATION
                            </span>
                          )}
                          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                            Target:{' '}
                            {p.targetEntity?.entityType === 'report' && p.parameters?.reportReferenceId
                              ? `Report ${p.parameters.reportReferenceId}`
                              : p.targetEntity?.entityType === 'incident' && (p.parameters?.targetIncidentReferenceId || p.parameters?.referenceId)
                              ? `Incident ${p.parameters?.targetIncidentReferenceId || p.parameters?.referenceId}`
                              : `${p.targetEntity?.entityType || 'entity'} (${p.targetEntity?.entityId || '—'})`}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                          Proposed by: {p.proposedBy?.name || (p.origin === 'autonomous_agent' ? 'CivicOps Autonomous Agent' : 'Municipal Officer')} · Created:{' '}
                          {new Date(p.createdAt).toLocaleString()}
                        </div>
                      </div>

                      {/* Status Badge */}
                      <span
                        className={`badge ${
                          isExecuted
                            ? 'badge-success'
                            : isApproved
                            ? 'badge-primary'
                            : isRejected
                            ? 'badge-danger'
                            : 'badge-warning'
                        }`}
                        style={{ fontSize: '0.7rem' }}
                      >
                        {p.status.toUpperCase().replace('_', ' ')}
                      </span>
                    </div>

                    {/* Specific Action Parameters Evidence */}
                    {p.actionType === 'create_incident' && p.parameters && (
                      <div
                        style={{
                          padding: '0.75rem',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.75rem',
                          marginBottom: '0.5rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem'
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.5rem' }}>
                          <div>
                            <strong>Title:</strong>{' '}
                            {p.parameters.reportReferenceId && (
                              <span className="badge badge-secondary" style={{ fontSize: '0.68rem', marginRight: '0.35rem' }}>
                                {p.parameters.reportReferenceId}
                              </span>
                            )}
                            <span style={{ fontWeight: 600 }}>{p.parameters.title}</span>
                          </div>
                          <div><strong>Category:</strong> <code>{p.parameters.category}</code></div>
                          <div><strong>Priority:</strong> <span style={{ textTransform: 'uppercase', fontWeight: 700 }}>{p.parameters.priority}</span></div>
                          <div><strong>Department:</strong> {p.parameters.assignedDepartment}</div>
                        </div>
                        {p.parameters.reportDescription && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', backgroundColor: '#ffffff', padding: '0.4rem 0.5rem', borderRadius: '4px', border: '1px solid #e2e8f0', lineHeight: 1.4 }}>
                            <strong>Citizen Description:</strong> “{p.parameters.reportDescription}”
                          </div>
                        )}
                        {p.parameters.location?.address && <div><strong>Location:</strong> {p.parameters.location.address}</div>}
                      </div>
                    )}

                    {p.actionType === 'link_report' && p.parameters && (
                      <div
                        style={{
                          padding: '0.85rem',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.78rem',
                          marginBottom: '0.5rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.75rem'
                        }}
                      >
                        {/* Comparison between Source Report and Target Incident */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '0.85rem' }}>
                          {/* Incoming Duplicate Report */}
                          <div style={{ backgroundColor: '#ffffff', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                              <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 700 }}>
                                Incoming Duplicate Report
                              </span>
                              {p.parameters.reportReferenceId && (
                                <span className="badge badge-secondary" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
                                  {p.parameters.reportReferenceId}
                                </span>
                              )}
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-text-primary)' }}>
                              {p.parameters.reportTitle || `Report #${p.parameters.reportId || p.targetEntity?.entityId}`}
                            </div>
                            {p.parameters.reportDescription && (
                              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', lineHeight: 1.4, backgroundColor: '#f8fafc', padding: '0.45rem 0.6rem', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                “{p.parameters.reportDescription}”
                              </div>
                            )}
                            {p.parameters.reportAddress && (
                              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                                📍 {p.parameters.reportAddress}
                              </div>
                            )}
                          </div>

                          {/* Matching Active Incident */}
                          <div style={{ backgroundColor: '#ffffff', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                              <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 700 }}>
                                Matching Active Incident
                              </span>
                              {p.parameters.targetIncidentReferenceId && (
                                <span className="badge badge-primary" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
                                  {p.parameters.targetIncidentReferenceId}
                                </span>
                              )}
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-text-primary)' }}>
                              {p.parameters.targetIncidentTitle || `Incident #${p.parameters.targetIncidentId}`}
                            </div>
                            {p.parameters.targetIncidentDescription && (
                              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', lineHeight: 1.4, backgroundColor: '#f8fafc', padding: '0.45rem 0.6rem', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                “{p.parameters.targetIncidentDescription}”
                              </div>
                            )}
                            {p.parameters.targetIncidentCategory && (
                              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                                📁 Category: {p.parameters.targetIncidentCategory}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Match Metrics & Operator Hint */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', fontSize: '0.75rem', borderTop: '1px dashed #cbd5e1', paddingTop: '0.5rem' }}>
                          <div>
                            <strong>Similarity Match:</strong>{' '}
                            <span style={{ fontWeight: 700, color: '#15803d' }}>
                              {typeof p.parameters.similarityScore === 'number' ? `${(p.parameters.similarityScore * 100).toFixed(0)}%` : 'N/A'}
                            </span>
                          </div>
                          <div>
                            <strong>Distance:</strong>{' '}
                            <span style={{ fontWeight: 700 }}>
                              {p.parameters.distanceMeters != null ? `${Math.round(p.parameters.distanceMeters)}m` : 'N/A'}
                            </span>
                          </div>
                          {isPending && (
                            <div style={{ marginLeft: 'auto', fontSize: '0.72rem', color: '#475569', fontStyle: 'italic' }}>
                              Review duplicate match above · Click <strong>Approve Blueprint</strong> below to link
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {p.actionType === 'escalate_issue' && p.parameters && (
                      <div
                        style={{
                          padding: '0.5rem 0.75rem',
                          backgroundColor: '#fff7ed',
                          border: '1px solid #fed7aa',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.75rem',
                          marginBottom: '0.5rem'
                        }}
                      >
                        <div><strong>Escalate To Priority:</strong> <span style={{ textTransform: 'uppercase', fontWeight: 700, color: '#c2410c' }}>{p.parameters.priority}</span></div>
                        {p.parameters.hoursOverdue && <div><strong>Overdue Duration:</strong> {p.parameters.hoursOverdue} hours past deadline</div>}
                        {p.parameters.assignedWorkerName && <div><strong>Assigned Worker:</strong> {p.parameters.assignedWorkerName}</div>}
                      </div>
                    )}

                    {/* Reasoning */}
                    <div
                      style={{
                        padding: '0.65rem 0.85rem',
                        backgroundColor: 'var(--color-surface-muted)',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: 'var(--font-size-xs)',
                        marginBottom: '0.75rem',
                        color: 'var(--color-text-secondary)'
                      }}
                    >
                      <strong>Reasoning:</strong> {p.reason || p.reasoning}
                    </div>

                    {/* Review & Execution Metadata */}
                    {(p.approvedBy || p.rejectedBy || p.review?.reviewedBy) && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                        Reviewed by {p.approvedBy?.name || p.rejectedBy?.name || p.review?.reviewedBy} ({p.rejectionReason || p.review?.notes || p.status})
                      </div>
                    )}

                    {p.executedAt && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-success)', fontWeight: 600, marginBottom: '0.5rem' }}>
                        Executed by {p.executedBy?.name || 'Authorized Officer'} at {new Date(p.executedAt).toLocaleString()}
                        {p.executionResult?.referenceId && ` (Ref: ${p.executionResult.referenceId})`}
                      </div>
                    )}

                    {p.status === 'failed' && p.executionResult?.error && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-danger)', fontWeight: 600, marginBottom: '0.5rem' }}>
                        Execution Error: {p.executionResult.error}
                      </div>
                    )}

                    {/* Action Execution Controls */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: '0.5rem',
                        marginTop: '0.75rem',
                        paddingTop: '0.5rem',
                        borderTop: '1px solid var(--color-border)'
                      }}
                    >
                      {isPending && ['supervisor', 'admin'].includes(role) && (
                        <>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={proposalActionLoading === p._id}
                            onClick={() => handleReviewProposal(p._id, 'rejected')}
                          >
                            Reject
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={proposalActionLoading === p._id}
                            onClick={() => handleReviewProposal(p._id, 'approved')}
                          >
                            Approve Blueprint
                          </Button>
                        </>
                      )}

                      {isApproved && ['supervisor', 'admin'].includes(role) && (
                        <Button
                          variant="primary"
                          size="sm"
                          icon={PlayCircle}
                          disabled={proposalActionLoading === p._id}
                          onClick={() => handleExecuteProposal(p._id)}
                        >
                          {proposalActionLoading === p._id ? 'Executing...' : 'Execute Approved Action'}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            </>
            )}

            {/* Manual Review Queue Tab View */}
            {actionSubTab === 'manual_review' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {manualReviewError && (
                  <ErrorAlert message={manualReviewError} onDismiss={() => setManualReviewError(null)} />
                )}

                {loadingManualReview ? (
                  <div style={{ padding: '3rem 0', textAlign: 'center' }}>
                    <LoadingSpinner size="md" />
                    <div style={{ marginTop: '0.5rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                      Loading manual review queue...
                    </div>
                  </div>
                ) : manualReviewQueue.reports.length === 0 ? (
                  <div
                    style={{
                      padding: '3rem 1rem',
                      textAlign: 'center',
                      backgroundColor: '#ffffff',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-border)'
                    }}
                  >
                    <CheckCircle2 size={28} style={{ color: 'var(--color-success)', margin: '0 auto 0.5rem auto' }} />
                    <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '0.95rem' }}>Manual Review Queue Clear</h4>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                      No reports currently require manual operator inspection in {manualReviewQueue.department || 'your department'}.
                    </p>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {manualReviewQueue.reports.map((rep) => (
                        <div
                          key={rep._id}
                          className="card"
                          style={{
                            padding: '1.25rem',
                            backgroundColor: '#ffffff',
                            borderLeft: '4px solid #f59e0b',
                            borderRadius: 'var(--radius-md)'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <span className="badge" style={{ backgroundColor: 'var(--color-surface-muted)', fontWeight: 700, fontSize: '0.7rem' }}>
                                {rep.category?.toUpperCase() || 'OTHER'}
                              </span>
                              <span className="badge" style={{ backgroundColor: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', fontWeight: 700, fontSize: '0.7rem' }}>
                                ⚠️ {rep.aiMetadata?.triage?.decision === 'AMBIGUOUS' ? 'AMBIGUOUS CANDIDATE' : 'MANUAL REVIEW REQUIRED'}
                              </span>
                              <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                                {rep.referenceId || rep._id}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                              Submitted: {new Date(rep.createdAt).toLocaleString()}
                            </div>
                          </div>

                          <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
                            {rep.title}
                          </h4>
                          <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.8rem', color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>
                            {rep.description}
                          </p>

                          {rep.location?.address && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                              📍 {rep.location.address}
                            </div>
                          )}

                          {rep.aiMetadata?.triage?.reason && (
                            <div
                              style={{
                                padding: '0.5rem 0.75rem',
                                backgroundColor: '#fffbeb',
                                border: '1px solid #fef3c7',
                                borderRadius: 'var(--radius-sm)',
                                fontSize: '0.75rem',
                                color: '#92400e',
                                lineHeight: 1.4
                              }}
                            >
                              <strong>Triage Finding:</strong> {rep.aiMetadata.triage.reason}
                              {rep.aiMetadata.triage.score !== null && rep.aiMetadata.triage.score !== undefined && (
                                <span style={{ marginLeft: '0.5rem', fontWeight: 700 }}>
                                  (Score: {Math.round(rep.aiMetadata.triage.score * 100)}%
                                  {rep.aiMetadata.triage.distanceMeters !== null && rep.aiMetadata.triage.distanceMeters !== undefined ? ` · Distance: ${Math.round(rep.aiMetadata.triage.distanceMeters)}m` : ''})
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Pagination Controls */}
                    {manualReviewQueue.pages > 1 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', padding: '0.5rem 0', fontSize: '0.8rem' }}>
                        <span style={{ color: 'var(--color-text-muted)' }}>
                          Page {manualReviewQueue.page} of {manualReviewQueue.pages} ({manualReviewQueue.total} reports)
                        </span>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={manualReviewQueue.page <= 1 || loadingManualReview}
                            onClick={() => loadManualReviewQueue(manualReviewQueue.page - 1)}
                          >
                            Previous
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={manualReviewQueue.page >= manualReviewQueue.pages || loadingManualReview}
                            onClick={() => loadManualReviewQueue(manualReviewQueue.page + 1)}
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

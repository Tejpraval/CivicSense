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
      setProposals(res?.data || []);
    } catch (err) {
      setProposalError(err.message || 'Failed to load action proposals');
    } finally {
      setLoadingProposals(false);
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
          width: '100%',
          maxWidth: '820px',
          height: '85vh',
          maxHeight: '740px',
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
                  onClick={loadProposals}
                  disabled={loadingProposals}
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'var(--color-surface-muted)',
                              color: 'var(--color-text-primary)',
                              fontSize: '0.7rem',
                              fontWeight: 700
                            }}
                          >
                            {p.actionType.toUpperCase().replace('_', ' ')}
                          </span>
                          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                            Target: {p.targetEntity?.entityType} ({p.targetEntity?.entityId})
                          </span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                          Proposed by: {p.proposedBy?.name || 'Officer'} · Created:{' '}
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
                      <strong>Reasoning:</strong> {p.reasoning}
                    </div>

                    {/* Review & Execution Metadata */}
                    {p.review?.reviewedBy && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                        Reviewed by {p.review.reviewedBy} at {new Date(p.review.reviewedAt).toLocaleString()} ({p.review.notes})
                      </div>
                    )}

                    {p.execution?.executedAt && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-success)', fontWeight: 600 }}>
                        Executed at {new Date(p.execution.executedAt).toLocaleString()}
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
          </div>
        )}
      </div>
    </div>
  );
}

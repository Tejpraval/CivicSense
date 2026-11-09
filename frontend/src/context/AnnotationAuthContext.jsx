import React, { createContext, useContext, useState, useEffect } from 'react';
import { annotationClient, getAuthToken, setAuthToken } from '../services/annotationClient';

const AnnotationAuthContext = createContext(null);

export const AnnotationAuthProvider = ({ children }) => {
  const [annotator, setAnnotator] = useState(null);
  const [token, setTokenState] = useState(getAuthToken());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      const storedToken = getAuthToken();
      if (!storedToken) {
        setLoading(false);
        return;
      }
      try {
        const res = await annotationClient.getMe();
        if (res.success && res.annotator) {
          setAnnotator(res.annotator);
          setTokenState(storedToken);
        } else {
          setAuthToken(null);
          setTokenState(null);
          setAnnotator(null);
        }
      } catch (err) {
        console.warn('Failed restoring annotation session:', err.message);
        setAuthToken(null);
        setTokenState(null);
        setAnnotator(null);
      } finally {
        setLoading(false);
      }
    };

    initAuth();
  }, []);

  const login = async (username, password) => {
    const res = await annotationClient.login(username, password);
    if (res.success && res.token) {
      setTokenState(res.token);
      setAnnotator(res.annotator);
    }
    return res;
  };

  const logout = () => {
    annotationClient.logout();
    setTokenState(null);
    setAnnotator(null);
  };

  const isRater = annotator?.role === 'annotator';
  const isAdjudicator = annotator?.role === 'adjudicator';
  const isAuthenticated = Boolean(annotator && token);

  return (
    <AnnotationAuthContext.Provider
      value={{
        annotator,
        token,
        loading,
        isAuthenticated,
        isRater,
        isAdjudicator,
        login,
        logout
      }}
    >
      {children}
    </AnnotationAuthContext.Provider>
  );
};

export const useAnnotationAuth = () => {
  const context = useContext(AnnotationAuthContext);
  if (!context) {
    throw new Error('useAnnotationAuth must be used within an AnnotationAuthProvider');
  }
  return context;
};

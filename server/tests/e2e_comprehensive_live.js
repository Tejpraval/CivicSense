/**
 * Real Local End-to-End Test for Comprehensive AI Multimodal Fusion (Milestone 4.6)
 * Pipeline: HTTP -> Express -> FastAPI (port 8000) -> Ollama (llava:7b + llama3.2:3b) -> MongoDB
 * 
 * Verifies:
 * - Real live Vision AI perception with llava:7b
 * - Real visual evidence normalization and trust gating
 * - Real live CivicFix multi-agent reasoning with llama3.2:3b
 * - MongoDB persistence of both aiMetadata.vision and aiMetadata.civicfix
 * - Citizen category remains strictly unchanged
 * - Report status remains strictly unchanged
 * - No base64 strings persisted in MongoDB
 * - Staged images cleaned up after test execution
 */

global.jest = { setTimeout: () => {} };
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const Report = require('../src/models/Report');
const { generateReferenceId } = require('../src/utils/referenceIdGenerator');

async function runLiveE2E() {
  console.log('================================================================');
  console.log('CivicSense Phase 4A Milestone 4.6 Real Live Multimodal E2E Test');
  console.log('Pipeline: Express -> FastAPI (/vision + /civicfix) -> Ollama -> MongoDB');
  console.log('================================================================\n');

  await connectTestDB();
  await clearTestDB();

  const uploadDir = path.resolve(__dirname, '../uploads/reports');
  const sourceImage = path.resolve(__dirname, '../../ai-services/evaluation/dataset/images/roads_pothole_crater_01.jpg');
  const targetImage = path.join(uploadDir, 'e2e_comprehensive_sample.jpg');

  try {
    if (!fs.existsSync(sourceImage)) {
      throw new Error(`Source test image not found at ${sourceImage}`);
    }

    // Stage test image into uploads/reports
    fs.copyFileSync(sourceImage, targetImage);
    console.log(`[E2E] Staged benchmark image to ${targetImage}`);

    // 1. Register Citizen User
    console.log('[E2E] Registering citizen user...');
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Live Fusion Citizen',
        email: 'fusion.citizen@example.com',
        password: 'Password123'
      });

    if (regRes.status !== 201 && regRes.status !== 200) {
      throw new Error(`Registration failed: ${JSON.stringify(regRes.body)}`);
    }

    const citizenToken = regRes.body.data.token;
    const citizenUser = regRes.body.data.user;
    console.log(`[E2E] Registered citizen user: ${citizenUser.email}`);

    // 2. Create Initial Report in MongoDB
    console.log('[E2E] Creating complaint report with image evidence in MongoDB...');
    const report = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Dangerous Deep Asphalt Pothole',
      description: 'Massive pothole crater on main carriageway near Sector 17 market gate creating vehicle traffic hazard.',
      category: 'roads',
      location: {
        address: 'Main Street near Market Gate, Sector 17',
        coordinates: { latitude: 30.7333, longitude: 76.7794 }
      },
      images: [
        {
          url: '/uploads/reports/e2e_comprehensive_sample.jpg',
          originalName: 'roads_pothole_crater_01.jpg',
          mimeType: 'image/jpeg',
          size: fs.statSync(targetImage).size
        }
      ],
      status: 'submitted'
    });

    const reportId = report._id.toString();
    console.log(`[E2E] Created report ID: ${reportId} with category: ${report.category}`);

    // 3. Execute Real Comprehensive Analysis via Express HTTP
    console.log('\n[E2E] Executing POST /api/reports/:id/analyze with analysisType: "comprehensive"...');
    console.log('[E2E] (This runs live llava:7b perception, trust normalization, and live CivicFix reasoning)...');
    
    const startTime = Date.now();
    const analyzeRes = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`[E2E] Request completed in ${duration}s with HTTP Status: ${analyzeRes.status}`);

    if (analyzeRes.status !== 200) {
      console.error('[E2E] Analysis error details:', JSON.stringify(analyzeRes.body, null, 2));
      throw new Error(`Comprehensive analysis failed with HTTP ${analyzeRes.status}`);
    }

    const resData = analyzeRes.body.data.report;

    // 4. Verify MongoDB Persisted State
    console.log('\n[E2E] Fetching updated report directly from MongoDB...');
    const updated = await Report.findById(reportId).lean();

    console.log('----------------------------------------------------');
    console.log('MongoDB Verification Results:');
    console.log('----------------------------------------------------');
    console.log(`Overall AI Status:          ${updated.aiMetadata?.status}`);
    console.log(`Vision Status:              ${updated.aiMetadata?.vision?.status}`);
    console.log(`Vision Model:               ${updated.aiMetadata?.vision?.model}`);
    console.log(`Vision Summary:             ${updated.aiMetadata?.vision?.summary?.substring(0, 80)}...`);
    console.log(`Vision Detected Issue:      ${updated.aiMetadata?.vision?.detectedIssue}`);
    console.log(`Vision Usability:           ${updated.aiMetadata?.vision?.quality?.usability}`);
    console.log(`Vision Confidence:          ${updated.aiMetadata?.vision?.confidence}`);
    console.log(`CivicFix Recommendation:    ${updated.aiMetadata?.civicfix?.recommendation}`);
    console.log(`CivicFix Final Reason:      ${updated.aiMetadata?.civicfix?.finalReason?.substring(0, 80)}...`);
    console.log(`CivicFix Category:          ${updated.aiMetadata?.civicfix?.category}`);
    console.log(`Evidence Sufficiency:       ${updated.aiMetadata?.civicfix?.evidenceAssessment?.sufficiency}`);
    console.log(`Citizen Report Category:    ${updated.category} (IMMUTABLE INVARIANT)`);
    console.log(`Report Lifecycle Status:    ${updated.status} (IMMUTABLE INVARIANT)`);
    console.log('----------------------------------------------------\n');

    // Assertions
    if (updated.aiMetadata?.status !== 'completed') {
      throw new Error(`Expected overall AI status 'completed', got '${updated.aiMetadata?.status}'`);
    }
    if (updated.aiMetadata?.vision?.status !== 'completed') {
      throw new Error(`Expected vision status 'completed', got '${updated.aiMetadata?.vision?.status}'`);
    }
    if (!updated.aiMetadata?.civicfix?.recommendation) {
      throw new Error('CivicFix recommendation is missing from persisted MongoDB document');
    }
    if (updated.category !== 'roads') {
      throw new Error(`Citizen category violated! Expected 'roads', got '${updated.category}'`);
    }
    if (updated.status !== 'submitted') {
      throw new Error(`Report status violated! Expected 'submitted', got '${updated.status}'`);
    }

    // Check for base64 leaks in MongoDB
    const docString = JSON.stringify(updated);
    if (docString.includes('base64') || docString.includes('data:image/')) {
      throw new Error('Base64 image data detected in MongoDB document!');
    }
    console.log('[E2E] Base64 containment verified: 0 base64 strings present in database.');

    console.log('\n====================================================');
    console.log('>>> ALL LIVE MULTIMODAL E2E TESTS PASSED 100% <<<');
    console.log('====================================================');
  } finally {
    // Cleanup staged image
    if (fs.existsSync(targetImage)) {
      fs.unlinkSync(targetImage);
      console.log(`[E2E] Cleaned up staged image: ${targetImage}`);
    }
    await disconnectTestDB();
  }
}

runLiveE2E().catch(err => {
  console.error('[E2E ERROR]:', err);
  process.exit(1);
});

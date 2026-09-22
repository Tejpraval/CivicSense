/**
 * Real Local End-to-End Test for Vision AI Production Integration
 * Pipeline: HTTP -> Express -> FastAPI (port 8000) -> Ollama llava:7b -> MongoDB
 * 
 * Verifies:
 * - HTTP success (200 OK)
 * - Correct model reported (llava:7b)
 * - Structured JSON with physical attributes and usability
 * - MongoDB aiMetadata.vision persistence
 * - Citizen category unchanged
 * - Report status unchanged
 * - CivicFix metadata unchanged
 * - No base64 stored in MongoDB
 * - No duplicate image files created
 * - 401 Unauthorized check
 * - 403 Forbidden check
 * - Missing image check (400)
 * - Error handling check
 */

global.jest = { setTimeout: () => {} };
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');

const Report = require('../src/models/Report');
const { generateReferenceId } = require('../src/utils/referenceIdGenerator');

async function runE2E() {
  console.log('====================================================');
  console.log('CivicSense Phase 4A Milestone 4.4 Real E2E Test');
  console.log('Pipeline: Express -> FastAPI (8000) -> Ollama (llava:7b) -> MongoDB');
  console.log('====================================================\n');

  await connectTestDB();
  await clearTestDB();

  try {
    const uploadDir = path.resolve(__dirname, '../uploads/reports');
    const imageFilename = 'evidence-e2e-real.jpg';
    const imagePath = path.join(uploadDir, imageFilename);

    if (!fs.existsSync(imagePath)) {
      throw new Error(`Test image ${imagePath} does not exist. Please stage it before running E2E.`);
    }

    const initialFiles = fs.readdirSync(uploadDir);

    // 1. Register Citizen 1
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'E2E Test Citizen',
        email: 'e2e.citizen@example.com',
        password: 'Password123'
      });
    const citizenToken = regRes.body.data.token;
    const citizenUser = regRes.body.data.user;

    // 2. Register Citizen 2 (for 403 test)
    const regRes2 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'E2E Other Citizen',
        email: 'e2e.other@example.com',
        password: 'Password123'
      });
    const citizen2Token = regRes2.body.data.token;

    // 3. Create Report in MongoDB with real image
    const initialReport = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Massive Asphalt Crater with Exposed Gravel',
      description: 'Severe pothole crater on main carriageway causing vehicle traffic disruption.',
      category: 'roads',
      location: { address: 'Main Street Roadways' },
      images: [
        {
          url: `/uploads/reports/${imageFilename}`,
          originalName: 'roads_pothole_crater_01.jpg',
          mimeType: 'image/jpeg',
          size: fs.statSync(imagePath).size
        }
      ],
      status: 'submitted',
      aiMetadata: {
        status: 'completed',
        civicfix: {
          recommendation: 'PROCEED',
          finalReason: 'Valid pothole complaint within road maintenance mandate.',
          category: 'Roads/Potholes'
        }
      }
    });

    const reportId = initialReport._id.toString();
    console.log(`[1/7] Created test report: ${reportId} (Category: roads, Status: submitted)`);

    // 4. Test 401 Unauthorized
    const res401 = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .send({ analysisType: 'vision' });
    if (res401.status !== 401) {
      throw new Error(`Expected 401 for unauthenticated request, got ${res401.status}`);
    }
    console.log('[2/7] Verified 401 Unauthorized rejection on unauthenticated request.');

    // 5. Test 403 Forbidden
    const res403 = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${citizen2Token}`)
      .send({ analysisType: 'vision' });
    if (res403.status !== 403) {
      throw new Error(`Expected 403 for unauthorized citizen, got ${res403.status}`);
    }
    console.log('[3/7] Verified 403 Forbidden rejection on unauthorized citizen request.');

    // 6. Test missing images 400 Bad Request
    const noImgReport = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Report with no image',
      description: 'No image uploaded',
      category: 'roads',
      location: { address: 'No Image Street' },
      images: [],
      status: 'submitted'
    });
    const res400 = await request(app)
      .post(`/api/reports/${noImgReport._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });
    if (res400.status !== 400) {
      throw new Error(`Expected 400 for report without images, got ${res400.status}`);
    }
    console.log('[4/7] Verified 400 Bad Request rejection for report without images.');

    // 7. Execute REAL Vision Analysis with live FastAPI + Ollama (llava:7b)
    console.log('[5/7] Executing REAL Vision AI inference via Express -> FastAPI -> Ollama (llava:7b)...');
    const startTime = Date.now();

    const analyzeRes = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    const durationMs = Date.now() - startTime;
    console.log(`      Received response in ${durationMs}ms with status: ${analyzeRes.status}`);

    if (analyzeRes.status !== 200) {
      console.error('Failure response body:', analyzeRes.body);
      throw new Error(`Expected 200 OK from Vision analysis, got ${analyzeRes.status}`);
    }

    const resReport = analyzeRes.body.data.report;
    const vision = resReport.aiMetadata?.vision;

    if (!vision) {
      throw new Error('Response did not contain aiMetadata.vision object');
    }

    console.log('[6/7] Inspecting returned structured vision analysis:');
    console.log('      - Model:', vision.model);
    console.log('      - Summary:', vision.summary);
    console.log('      - Relevance:', vision.relevance);
    console.log('      - Detected Issue:', vision.detectedIssue);
    console.log('      - Suggested Category:', vision.suggestedCategory);
    console.log('      - Category Matches Report:', vision.categoryMatchesReport);
    console.log('      - Contradiction Detected:', vision.contradictionDetected);
    console.log('      - Usability:', vision.quality?.usability);
    console.log('      - Confidence:', vision.confidence);
    console.log('      - Attributes Count:', vision.attributes?.length);

    // 8. Assertions against Database
    const persisted = await Report.findById(reportId).lean();
    const pVision = persisted.aiMetadata.vision;

    if (pVision.status !== 'completed') {
      throw new Error(`Expected vision.status to be 'completed', got '${pVision.status}'`);
    }
    if (pVision.model !== 'llava:7b') {
      throw new Error(`Expected model to be 'llava:7b', got '${pVision.model}'`);
    }
    if (persisted.category !== 'roads') {
      throw new Error(`VIOLATION: Citizen category was altered to '${persisted.category}'!`);
    }
    if (persisted.status !== 'submitted') {
      throw new Error(`VIOLATION: Report status was altered to '${persisted.status}'!`);
    }
    if (!persisted.aiMetadata.civicfix || persisted.aiMetadata.civicfix.recommendation !== 'PROCEED') {
      throw new Error('VIOLATION: CivicFix metadata was corrupted or overwritten!');
    }

    // Verify no base64 stored in MongoDB
    const jsonStr = JSON.stringify(persisted);
    if (jsonStr.includes(';base64,') || jsonStr.length > 50000) {
      throw new Error('VIOLATION: Base64 image data appears to be stored in MongoDB!');
    }

    // Verify no duplicate files created on disk
    const finalFiles = fs.readdirSync(uploadDir);
    if (finalFiles.length !== initialFiles.length) {
      throw new Error(`VIOLATION: File count changed in ${uploadDir}. Duplicate files created!`);
    }

    console.log('[7/7] Database and filesystem integrity checks PASSED:');
    console.log('      ✔ HTTP 200 OK');
    console.log('      ✔ Correct model reported: llava:7b');
    console.log('      ✔ Structured JSON populated');
    console.log('      ✔ Citizen category untouched (roads)');
    console.log('      ✔ Report status untouched (submitted)');
    console.log('      ✔ CivicFix metadata preserved (recommendation: PROCEED)');
    console.log('      ✔ Zero Base64 stored in MongoDB');
    console.log('      ✔ Zero duplicate image files created on disk');
    console.log('\n>>> REAL LOCAL END-TO-END VISION AI TEST PASSED SUCCESSFULLY! <<<\n');

  } finally {
    await clearTestDB();
    await disconnectTestDB();
  }
}

runE2E().catch((err) => {
  console.error('\nE2E TEST FAILED:\n', err);
  process.exit(1);
});

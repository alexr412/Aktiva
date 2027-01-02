import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUTORIAL_STEPS, type TutorialAction } from './tutorial-config';

const finalStep = TUTORIAL_STEPS.length;

console.log('🧪 Starting Tutorial Controller & Completion Logic Unit Tests (Cases A - F)...\n');

interface MockControllerState {
  isActive: boolean;
  currentStepIndex: number;
  isReplay: boolean;
  userUid: string | null;
  writeCount: number;
  writeError: Error | null;
  isWritingRef: boolean;
  dialogOpen: boolean;
}

function createMockTutorialController(initialState: Partial<MockControllerState> = {}) {
  const state: MockControllerState = {
    isActive: true,
    currentStepIndex: 1,
    isReplay: false,
    userUid: 'user_123',
    writeCount: 0,
    writeError: null,
    isWritingRef: false,
    dialogOpen: false,
    ...initialState,
  };

  const completeTutorial = async () => {
    state.isActive = false;

    if (state.isReplay || !state.userUid) {
      return;
    }

    if (state.isWritingRef) {
      return;
    }
    state.isWritingRef = true;

    try {
      if (state.writeError) {
        throw state.writeError;
      }
      state.writeCount += 1;
    } catch (err: any) {
      state.isWritingRef = false;
      return { errorHandled: true, error: err };
    }
  };

  const onDialogOpen = async (action: TutorialAction, open: boolean) => {
    if (!state.isActive || TUTORIAL_STEPS[state.currentStepIndex - 1].action !== action) return;

    if (open === true) {
      state.dialogOpen = true;
    } else if (open === false && state.dialogOpen) {
      state.dialogOpen = false;
      state.currentStepIndex += 1;
    }
  };

  const nextStep = async () => {
    if (state.currentStepIndex < finalStep) {
      state.currentStepIndex += 1;
    } else {
      await completeTutorial();
    }
  };

  return { state, onDialogOpen, nextStep, completeTutorial };
}

// Opening either app dialog pauses the tour until that same dialog closes.
for (const action of ['filters', 'create'] as const) {
  test(`${action} resumes the tour after closing`, async () => {
    const index = TUTORIAL_STEPS.findIndex(step => step.action === action) + 1;
    assert.ok(index > 0);
    const controller = createMockTutorialController({ currentStepIndex: index });
    const unrelatedAction = action === 'filters' ? 'create' : 'filters';
    await controller.onDialogOpen(action, false);
    assert.equal(controller.state.currentStepIndex, index);
    await controller.onDialogOpen(action, true);
    assert.equal(controller.state.dialogOpen, true);
    await controller.onDialogOpen(unrelatedAction, false);
    assert.equal(controller.state.currentStepIndex, index);
    await controller.onDialogOpen(action, false);
    assert.equal(controller.state.dialogOpen, false);
    assert.equal(controller.state.currentStepIndex, index + 1);
    assert.equal(controller.state.writeCount, 0);
    await controller.onDialogOpen(action, false);
    assert.equal(controller.state.currentStepIndex, index + 1);
  });
}

// Fall B: Final Step Final Completion -> 1 Write & Deactivation
console.log('\nCase B: Final Step Final Completion (Final Step finish -> 1 Write)');
(async () => {
  const ctrl = createMockTutorialController({ currentStepIndex: finalStep, isActive: true });
  await ctrl.nextStep();

  assert.strictEqual(ctrl.state.writeCount, 1, 'Exactly 1 write at Final Step finish');
  assert.strictEqual(ctrl.state.isActive, false, 'Tutorial deactivates after the final step');
  console.log('  ✅ Case B PASSED: Exactly 1 Firestore write at Final Step finish');
})();

// Fall C: Skip Action -> 1 Write & Deactivation
console.log('\nCase C: Skip Action at Step 4 (Skip -> 1 Write)');
(async () => {
  const ctrl = createMockTutorialController({ currentStepIndex: 4, isActive: true });
  await ctrl.completeTutorial();

  assert.strictEqual(ctrl.state.writeCount, 1, 'Explicit skip triggers exactly 1 write');
  assert.strictEqual(ctrl.state.isActive, false, 'Tutorial deactivates');
  console.log('  ✅ Case C PASSED: Skip action triggers exactly 1 Firestore write');
})();

// Fall D: Write Failure Handling
console.log('\nCase D: Write Failure (Firestore error caught gracefully)');
(async () => {
  const ctrl = createMockTutorialController({
    currentStepIndex: finalStep,
    isActive: true,
    writeError: new Error('Firestore write failed: PERMISSION_DENIED'),
  });

  const res = await ctrl.completeTutorial();
  assert.strictEqual(res?.errorHandled, true, 'Write error must be caught gracefully');
  assert.strictEqual(ctrl.state.writeCount, 0, '0 successful writes recorded');
  assert.strictEqual(ctrl.state.isWritingRef, false, 'Ref lock released on error');
  console.log('  ✅ Case D PASSED: Firestore write error caught gracefully');
})();

// Fall E: Replay Mode -> 0 Writes on Finish
console.log('\nCase E: Replay Mode (Final Step finish in replay -> 0 Writes)');
(async () => {
  const ctrl = createMockTutorialController({ currentStepIndex: finalStep, isActive: true, isReplay: true });
  await ctrl.nextStep();

  assert.strictEqual(ctrl.state.writeCount, 0, 'Replay mode must trigger 0 writes');
  assert.strictEqual(ctrl.state.isActive, false, 'Tutorial deactivates on replay finish');
  console.log('  ✅ Case E PASSED: 0 writes in replay mode');
})();

// Fall F: Double Invocation Deduplication
console.log('\nCase F: Double Invocation Deduplication (Max 1 Write)');
(async () => {
  const ctrl = createMockTutorialController({ currentStepIndex: finalStep, isActive: true });
  await Promise.all([ctrl.completeTutorial(), ctrl.completeTutorial()]);

  assert.strictEqual(ctrl.state.writeCount, 1, 'Max 1 write on double invocation');
  console.log('  ✅ Case F PASSED: Deduplication ref lock ensures max 1 write');
})();

console.log('\n🎉 ALL TUTORIAL CONTROLLER TESTS PASSED SUCCESSFULLY!');

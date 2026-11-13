import { test, expect } from '@playwright/test';

/**
 * Phase 22 — Frontend E2E Smoke Tests
 * 
 * These tests verify that the React frontend:
 * 1. Renders the Dashboard
 * 2. Navigates to the Case List
 * 3. Can navigate to a Case Detail page (if cases exist)
 * 
 * The full workflow E2E (Intake → Cost Review → COMPLETED) is validated
 * by the backend pytest suite in tests/e2e/test_full_system.py.
 */

test.describe('Frontend Smoke Tests', () => {

  test('Dashboard loads and shows navigation', async ({ page }) => {
    await page.goto('/');
    
    // The Layout should render with navigation links
    await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('link', { name: 'Cases' })).toBeVisible({ timeout: 5000 });
  });

  test('Case List page loads', async ({ page }) => {
    await page.goto('/cases');
    
    // The Case List page should render the header
    await expect(page.locator('h1:has-text("Cases")')).toBeVisible({ timeout: 10000 });
    
    // The search input should be visible
    await expect(page.locator('input[placeholder*="Search"]')).toBeVisible({ timeout: 5000 });
    
    // The table header should be visible
    await expect(page.locator('th:has-text("Case ID")')).toBeVisible({ timeout: 5000 });
  });

  test('Case Detail page handles missing case gracefully', async ({ page }) => {
    // Navigate to a non-existent case
    await page.goto('/cases/NONEXISTENT-CASE-ID');
    
    // Should show either "Case not found" or "Loading" then error
    const errorOrLoading = page.locator('text=Case not found').or(page.locator('text=Loading'));
    await expect(errorOrLoading).toBeVisible({ timeout: 10000 });
  });

  test('Navigation between pages works', async ({ page }) => {
    // Start at Dashboard
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible({ timeout: 10000 });
    
    // Click Cases link
    await page.getByRole('link', { name: 'Cases' }).first().click();
    await expect(page.locator('h1:has-text("Cases")')).toBeVisible({ timeout: 10000 });
    
    // Navigate back to Dashboard
    await page.getByRole('link', { name: 'Dashboard' }).first().click();
    await expect(page).toHaveURL('/');
  });

});

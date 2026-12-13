import { authRequired, requirePermission } from '../auth/middleware.js';
import { reachToolkitService } from '../services/reachToolkitService.js';

export function registerToolkitRoutes(app) {
  app.get('/api/toolkit/status', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json(reachToolkitService.getStatus());
  });

  app.post('/api/toolkit/sync', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      const { scope = 'slot' } = req.body || {};
      const result = await reachToolkitService.sync({ scope, force: true });
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/toolkit/order-status', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      const { practiceId, query, status, city, limit } = req.query;
      const result = await reachToolkitService.getOrderWiseStatus({
        practiceId,
        query,
        status,
        city,
        limit,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/toolkit/roi-practices', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      const { query, limit } = req.query;
      const practices = await reachToolkitService.searchRoiPractices({
        query,
        limit: Number(limit) || 15,
      });
      res.json({ practices });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/toolkit/roi-overall', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      const { practiceId, query, speciality } = req.query;
      const result = await reachToolkitService.getRoiOverall({
        practiceId,
        query,
        speciality,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/toolkit/slot-history', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      const { city, zone, keyword, position } = req.query;
      const result = await reachToolkitService.getSlotHistoryCheck({
        city,
        zone,
        keyword,
        position,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/toolkit/reach-alerts', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      const { city, zone, keyword, position, upcomingDays, limit } = req.query;
      const result = await reachToolkitService.getReachAlerts({
        city,
        zone,
        keyword,
        position,
        upcomingDays,
        limit,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
}

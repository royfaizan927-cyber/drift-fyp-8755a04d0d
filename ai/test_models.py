import unittest
from app import app

class ModelContract(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_collaborative_ranking(self):
        signals = [dict(uid='me', car='a', weight=1),
                   dict(uid='peer', car='a', weight=2),
                   dict(uid='peer', car='b', weight=5),
                   dict(uid='other', car='c', weight=20)]
        response = self.client.post('/recommend', json=dict(
            uid='me', ids=list('abc'), signals=signals)).get_json()
        self.assertEqual(response['mode'], 'Similar drivers')
        self.assertGreater(response['scores']['b'], response['scores']['c'])

    def test_price_bound(self):
        result = self.client.post('/prices', json=dict(
            pickup='2027-01-01', days=1,
            cars=[dict(id='x', rate=1000, demand=9)])).get_json()
        self.assertEqual(result['x'], 1500)

    def test_velocity(self):
        result = self.client.post('/risk', json=dict(
            days=2, amount=15000, recent=2)).get_json()
        self.assertGreaterEqual(result['risk'], 70)

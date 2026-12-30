"""Small synthetic grids for the pixel structure measurements."""
import unittest
import numpy as np

from pixel_metrics import components, edge_darkness, measure, runs, staircase, transitions


class PixelMetricsTest(unittest.TestCase):
    def test_diagonal_and_alpha_do_not_join_components(self):
        areas = components(np.array([[1, 0, 1], [0, 1, 1], [2, 2, 2]]))
        self.assertEqual(sorted(areas), [1, 3, 3])

    def test_spans_do_not_cross_holes_or_scanlines(self):
        mask = np.array([[1, 1, 0, 1, 1], [1, 1, 1, 1, 1]], bool)
        delta = np.array([[25, 0, 0, 25], [20, 10, 10, 30]])
        self.assertEqual(runs(mask, delta, 20).tolist(), [3])
        self.assertEqual(runs(mask, delta, 21).tolist(), [])

    def test_ramp_excludes_off_axis_hue(self):
        mask = np.ones((2, 3), bool)
        values = np.array([[[0, 0, 0], [15, 0, 0], [30, 0, 0]],
                           [[0, 0, 0], [15, 25, 0], [30, 0, 0]]])
        self.assertEqual(transitions(mask, values)[1:3], (1, 2))

    def test_outer_edges_only(self):
        mask = np.array([[1, 1, 1], [1, 0, 1], [1, 1, 1]], bool)
        self.assertEqual(staircase(mask).tolist(), [3, 3, 3, 3])
        self.assertEqual(len(edge_darkness(mask, mask.astype(float), 2)), 8)

    def test_threefold_control(self):
        frame = np.zeros((4, 6, 4), dtype=np.uint8)
        frame[..., 3] = 255
        frame[:, ::2, :3] = 255
        native = measure(frame)
        scaled = measure(frame.repeat(3, 0).repeat(3, 1))
        self.assertEqual(native["gap20"][0], 100)
        self.assertEqual(scaled["gap20"][2], 100)
        self.assertEqual(scaled["colors"], native["colors"])
        self.assertEqual(scaled["near"], native["near"])

    def test_blank_or_translucent_inputs_are_rejected(self):
        for a in (0, 128):
            with self.assertRaises(ValueError):
                measure(np.full((2, 2, 4), a, dtype=np.uint8))


if __name__ == "__main__":
    unittest.main()

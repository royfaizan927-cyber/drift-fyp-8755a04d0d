"""Rebuild compact browser-independent model parameters for the Node runtime."""
import json
from pathlib import Path
from app import model
from sklearn.ensemble._iforest import _average_path_length
from sklearn.tree import _tree

def tree_data(estimator):
    tree = estimator.tree_
    depths = tree.compute_node_depths() - 1
    extra = _average_path_length(tree.n_node_samples)
    return [float(depths[i]+extra[i]) if tree.children_left[i]==_tree.TREE_LEAF else
            [int(tree.feature[i]), float(tree.threshold[i]), int(tree.children_left[i]), int(tree.children_right[i])]
            for i in range(tree.node_count)]

root=Path(__file__).resolve().parent.parent
data=dict(norm=float(_average_path_length([model.max_samples_])[0]),
          threshold=float(-model.offset_),trees=[tree_data(t) for t in model.estimators_])
(root/'forest.json').write_text(json.dumps(data,separators=(',',':')))
rows=[[a,b,c] for a in [0,1,2,5] for b in [1,4,12,30] for c in [2500,55000,350000,750000]]
(root/'scores.json').write_text(json.dumps([[r,float(-s)] for r,s in zip(rows,model.score_samples(rows))]))

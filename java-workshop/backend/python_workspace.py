"""Entry points for Python workspace jobs in the existing student process."""
import ast
from contextlib import nullcontext, redirect_stderr, redirect_stdout
import json
import os
from pathlib import Path
import runpy
import sys


def run_cells(path):
    cells = json.loads(Path(path).read_text(encoding="utf-8"))
    namespace = {"__name__": "__main__", "display": print}
    with open(os.devnull, "w") as quiet:
        for index, source in enumerate(cells, 1):
            name = f"<ячейка {index}>"
            last = index == len(cells)
            output = nullcontext() if last else redirect_stdout(quiet)
            errors = nullcontext() if last else redirect_stderr(quiet)
            with output, errors:
                tree = ast.parse(source, filename=name)
                if last and tree.body and isinstance(tree.body[-1], ast.Expr):
                    # Evaluate the last expression once and render its repr like a notebook.
                    expression = ast.Expression(tree.body.pop().value)
                    exec(compile(tree, name, "exec"), namespace)
                    result = eval(compile(expression, name, "eval"), namespace)
                    if result is not None:
                        print(repr(result))
                else:
                    exec(compile(tree, name, "exec"), namespace)


def run_script(script, arguments):
    script = Path(script).resolve()
    sys.path.insert(0, str(script.parent))
    sys.argv = [str(script), *arguments]
    runpy.run_path(str(script), run_name="__main__")


if __name__ == "__main__":
    mode, target, *arguments = sys.argv[1:]
    if mode == "notebook":
        run_cells(target)
    else:
        run_script(target, arguments)

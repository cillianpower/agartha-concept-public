import gi
gi.require_version("Atspi", "2.0")
from gi.repository import Atspi
d = Atspi.get_desktop(0)
def walk(o, depth=0):
    try:
        r = o.get_role_name(); n = o.get_name() or ""
        try: e = o.get_extents(Atspi.CoordType.WINDOW)
        except Exception:
            class E: x=y=width=height=-1
            e = E()
        vis = o.get_state_set().contains(Atspi.StateType.SHOWING)
    except Exception as ex:
        print("  " * depth + "err", ex)
        return
    if depth >= 18 and depth < 34 and 0 <= e.y < 42:
        print("  " * depth + f"{r} [{n[:30]}] y{e.y} h{e.height} w{e.width}" + ("" if vis else " (hidden)"))
    for i in range(min(o.get_child_count(), 60)):
        walk(o.get_child_at_index(i), depth + 1)
for i in range(d.get_child_count()):
    app = d.get_child_at_index(i)
    if app and "autilus" in (app.get_name() or ""):
        walk(app)

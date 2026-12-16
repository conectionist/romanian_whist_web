// Writes tests/unit/fixtures/desktopLayouts.json: the desktop's own layouts for the web app's panel sizes, which
// src/table/geometry/layout.ts is checked against. It is linked to a built desktop client, whose commit goes into
// the fixture:
//
//   D=../romanian_whist_desktop; Q=<Qt>/gcc_64
//   c++ -std=gnu++20 -fPIC -I$D/src -I$Q/include -I$Q/include/QtCore -I$Q/include/QtGui tools/desktop_layouts.cpp \
//     $D/build/libdesktop_core.a $D/build/libs/RomanianWhistEngine/libromanian_whist_engine.a \
//     -L$Q/lib -Wl,-rpath,$Q/lib -lQt6Svg -lQt6Widgets -lQt6Gui -lQt6Core -o /tmp/desktop_layouts
//   /tmp/desktop_layouts $(git -C $D rev-parse --short HEAD) > tests/unit/fixtures/desktopLayouts.json

#include "table/TableLayout.h"

#include <cstdio>
#include <optional>
#include <string>
#include <vector>

namespace
{

using namespace tablelayout;

// The web app's panels at their largest, in their own units: for two to six players, with short names and with the
// longest, in English and Romanian.
Sizes sizesFor(unsigned int seats, bool wide)
{
    constexpr qreal heights[] = { 102.0, 129.0, 155.0, 181.0, 208.0 };
    const qreal height = heights[seats - 2];

    Sizes sizes;
    sizes.scores = QSizeF(wide ? 236.0 : 214.0, height);
    sizes.scoresFolded = QSizeF(wide ? 152.0 : 130.0, height);
    sizes.trick = QSizeF(264.0, 145.0);
    sizes.round = QSizeF(228.0, 97.0);
    sizes.history = QSizeF(wide ? 227.0 : 201.0, 76.0);
    sizes.lastTrick = QSizeF(wide ? 188.0 : 159.0, 76.0);
    sizes.strip = QSizeF(560.0, 134.0);
    return sizes;
}

std::string rect(const QRectF& r)
{
    char text[120];
    std::snprintf(text, sizeof text, "[%.4f,%.4f,%.4f,%.4f]", r.x(), r.y(), r.width(), r.height());
    return text;
}

std::string choice(const std::optional<bool>& value)
{
    return !value ? "null" : *value ? "true" : "false";
}

bool firstLine = true;

void write(unsigned int seats, QSizeF view, bool wide, const Wanted& wanted)
{
    std::printf("%s\n    {\"seats\":%u,\"view\":[%g,%g],\"wide\":%s,\"wanted\":[%s,%s,%s,%s],\"layout\":", firstLine ? "" : ",",
                seats, view.width(), view.height(), wide ? "true" : "false", choice(wanted.scoresOpen).c_str(),
                choice(wanted.trickShown).c_str(), wanted.mayOpen ? "true" : "false", wanted.mayShow ? "true" : "false");
    firstLine = false;

    const Solved solved = solve(seats, view, sizesFor(seats, wide), wanted);

    if(!solved.layout)
    {
        std::printf("null}");
        return;
    }

    const Layout& p = *solved.layout;
    std::string placed;

    for(const QRectF& seat : p.seats)
        placed += (placed.empty() ? "" : ",") + rect(seat);

    std::printf("{\"board\":%.6f,\"centre\":[%.4f,%.4f],\"forms\":[%d,%d,%d],", p.board, p.centre.x(), p.centre.y(),
                p.forms.slimTop, p.forms.slimYou, p.forms.icons);
    std::printf("\"scales\":[%.6f,%.6f,%.6f,%.6f,%.6f,%.6f,%.6f,%.6f],\"tab\":[%g,%g],", p.scales.top, p.scales.seat,
                p.scales.you, p.scales.trick, p.scales.round, p.scales.button, p.scales.strip, p.scales.hand,
                p.scales.tab.width(), p.scales.tab.height());
    std::printf("\"seats\":[%s],\"fan\":%s,\"history\":%s,\"lastTrick\":%s,\"round\":%s,\"strip\":%s,", placed.c_str(),
                rect(p.fan).c_str(), rect(p.history).c_str(), rect(p.lastTrick).c_str(), rect(p.round).c_str(),
                rect(p.strip).c_str());
    std::printf("\"scores\":%s,\"scoreTab\":%s,\"trick\":%s,\"trickTab\":%s,\"open\":[%d,%d]}}", rect(p.scores).c_str(),
                rect(p.scoreTab).c_str(), rect(p.trick).c_str(), rect(p.trickTab).c_str(), p.scoresOpen, p.trickShown);
}

} // namespace

int main(int argc, char** argv)
{
    const std::vector<QSizeF> windows{ { 1366, 640 },  { 1366, 722 },  { 1440, 744 },  { 1440, 810 },  { 1536, 684 },
                                       { 1600, 852 },  { 1920, 904 },  { 1920, 1034 }, { 2560, 1254 }, { 3840, 2114 },
                                       { 1366, 978 },  { 1366, 1300 }, { 2400, 640 },  { 1366, 604 },  { 1280, 674 } };

    std::printf("{\n  \"desktop\": \"%s\",\n  \"cases\": [", argc > 1 ? argv[1] : "unknown");

    for(unsigned int seats = 2; seats <= 6; seats++)
    {
        for(const QSizeF& view : windows)
            write(seats, view, false, {});

        for(const QSizeF& view : { QSizeF(1366, 640), QSizeF(1366, 722), QSizeF(1920, 1034) })
            write(seats, view, true, {});

        // The player's own choices, and a window that is being dragged.
        for(const QSizeF& view : { QSizeF(1366, 722), QSizeF(1920, 1034) })
        {
            write(seats, view, false, { false, std::nullopt, true, true });
            write(seats, view, false, { std::nullopt, false, true, true });
            write(seats, view, false, { true, true, true, true });
            write(seats, view, false, { std::nullopt, std::nullopt, false, true });
            write(seats, view, false, { std::nullopt, std::nullopt, true, false });
        }
    }

    std::printf("\n  ]\n}\n");
    return 0;
}

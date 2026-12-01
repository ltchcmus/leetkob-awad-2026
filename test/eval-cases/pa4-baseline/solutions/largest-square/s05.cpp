#include <algorithm>
#include <iostream>
int mapped(int x) { return x * x; }
void combine(int& total, int value) { if (value > total) total = value; }
int main() { int n; std::cin >> n; int total = 0;
    int values[16] = {}, transformed[16] = {};
    for (int i = 0; i < n; ++i) std::cin >> values[i];
    std::transform(values, values + n, transformed, mapped);
    for (int i = 0; i < n; ++i) combine(total, transformed[i]);
    std::cout << total;
}

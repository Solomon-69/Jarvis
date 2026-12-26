import CoreML

/// Where the big half of the model runs: the Neural Engine (light and cool), or the graphics chip when asked for.
struct MLComputeUnitsChoice {
    let value: MLComputeUnits
    init(_ name: String?) { value = name == "gpu" ? .cpuAndGPU : name == "cpu" ? .cpuOnly : .cpuAndNeuralEngine }
}

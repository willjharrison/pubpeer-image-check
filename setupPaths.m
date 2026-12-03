function setupPaths(usefulFunctionsDir)
% SETUPPATHS Ensures Will's Useful Functions (and image filters) are on the MATLAB path.

    if nargin < 1 || isempty(usefulFunctionsDir)
        usefulFunctionsDir = fullfile( ...
            getenv('HOME'), 'Library', 'CloudStorage', ...
            'OneDrive-UniversityoftheSunshineCoast', 'Useful Functions');
    end

    if ~isfolder(usefulFunctionsDir)
        error('setupPaths:NotFound', ...
            'Could not find Useful Functions at:\n  %s\nPass the path explicitly to setupPaths(dir).', ...
            usefulFunctionsDir);
    end

    if isempty(which('createBandPassFilters'))
        addpath(usefulFunctionsDir);
        addpath(fullfile(usefulFunctionsDir, 'Image processing filters'));
    end
end
